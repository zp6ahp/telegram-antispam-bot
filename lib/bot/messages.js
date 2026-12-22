import { getSettings } from '../settings-store.js';
import { bumpStats, migrateChatData } from '../chatdata.js';
import { getApi, tg, isExempt, sendHtml } from '../telegram.js';
import { runFilters, applyViolation, logEvent } from '../moderation.js';
import { getPendingCaptcha } from '../captcha.js';
import { getTrust, saveTrust, analyzeSandboxMessage, analyzeBio } from '../sandbox.js';
import { checkSpamDb } from '../spamdb.js';
import { truncate } from '../format.js';
import { handleNewMember } from './join.js';

async function handleChatMigration(chat, newChatId) {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    await sendHtml(
      await getApi(),
      newChatId,
      '✅ Чат стал супергруппой — настройки, статистика и журнал антиспама перенесены автоматически.'
    );
  } catch (error) {
    console.warn('[migration]', error?.message || error);
  }
}

export async function handleMessage(ctx) {
  const msg = ctx.msg;
  const chat = ctx.chat;
  if (!chat || !msg) return;
  if (!['group', 'supergroup'].includes(chat.type)) return;

  // Новые участники (сервисное сообщение)
  if (Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
    for (const user of msg.new_chat_members) {
      try {
        await handleNewMember({ api: ctx.api, chat, user, replyTo: msg.message_id });
      } catch (error) {
        console.warn('[new member]', error?.message || error);
      }
    }
    return;
  }

  // Апгрейд обычной группы до супергруппы — переносим настройки на новый ID
  if (msg.migrate_to_chat_id) {
    await handleChatMigration(chat, msg.migrate_to_chat_id);
    return;
  }

  // Прочие служебные сообщения
  if (
    msg.left_chat_member ||
    msg.new_chat_title ||
    msg.new_chat_photo ||
    msg.delete_chat_photo ||
    msg.group_chat_created ||
    msg.supergroup_chat_created ||
    msg.channel_chat_created ||
    msg.migrate_to_chat_id ||
    msg.migrate_from_chat_id ||
    msg.pinned_message
  ) {
    return;
  }

  if (msg.is_automatic_forward) return;

  const chatId = chat.id;
  const settings = await getSettings(chatId);
  if (!settings.enabled) return;

  // Сообщение от имени канала (не анонимный администратор этого чата).
  // Проверяем ДО from.is_bot: у сообщений от канала from может отсутствовать
  // или быть служебным ботом Telegram.
  if (msg.sender_chat) {
    if (Number(msg.sender_chat.id) === Number(chatId)) return; // анонимный админ
    if (settings.forwards?.blockChannelSenders === false) return;
    const sender = msg.sender_chat;
    await tg(ctx.api.deleteMessage(chatId, msg.message_id));
    const ban = await tg(ctx.api.banChatSenderChat(chatId, sender.id));
    await bumpStats(chatId, { spam: 1, ...(ban.ok ? { punishments: 1 } : {}) });
    await logEvent({
      api: ctx.api,
      chatId,
      chatTitle: chat.title || '',
      settings,
      entry: {
        type: 'ban',
        userId: sender.id,
        userName: sender.title || sender.username || 'Канал',
        reason: `Сообщение от имени канала${sender.title ? ` «${truncate(sender.title, 60)}»` : ''}`,
        filter: 'channelSenders',
        by: 'Автомодерация',
        ...(ban.ok ? {} : { error: ban.error }),
      },
    });
    return;
  }

  const from = msg.from;
  if (!from || from.is_bot) return;

  // Новый участник ещё не прошёл капчу — его сообщения удаляем
  if (settings.captcha.enabled) {
    const pending = await getPendingCaptcha(chatId, from.id);
    if (pending) {
      if (!pending.expired) {
        await tg(ctx.api.deleteMessage(chatId, msg.message_id));
      }
      return;
    }
  }

  if (await isExempt(settings, chatId, from.id)) return;

  await bumpStats(chatId, { messages: 1 });

  // Песочница новичка: усиленные проверки первых сообщений
  let trust = null;
  if (settings.sandbox?.enabled) {
    try {
      trust = await getTrust(chatId, from.id);
    } catch {
      trust = null;
    }
  }
  const inSandbox = Boolean(trust && !trust.trusted);

  if (inSandbox) {
    // 1) Повторная проверка по внешним базам (ловим «спящих» спамеров)
    if (settings.spamDb?.enabled && settings.spamDb.inSandbox) {
      try {
        const hit = await checkSpamDb(from.id, settings);
        if (hit.hit) {
          await applyViolation({
            api: ctx.api,
            chatId,
            chat,
            settings,
            message: msg,
            user: from,
            violation: {
              filter: 'spamDb',
              reason: hit.reason || 'Пользователь в базе спамеров',
              action: settings.spamDb.action || 'ban',
              muteMinutes: 60,
            },
          });
          return;
        }
      } catch (error) {
        console.warn('[spamdb sandbox]', error?.message || error);
      }
    }

    // 2) Описание профиля (bio) на первом сообщении — один раз
    if (settings.sandbox.checkBio && !trust.bioChecked && Number(trust.count || 0) === 0) {
      trust.bioChecked = true;
      try {
        const bioRes = await tg(ctx.api.getChat(from.id));
        if (bioRes.ok && bioRes.result?.bio) {
          const bioCheck = analyzeBio(bioRes.result.bio, settings);
          if (bioCheck.hit) {
            await saveTrust(chatId, from.id, trust);
            await applyViolation({
              api: ctx.api,
              chatId,
              chat,
              settings,
              message: msg,
              user: from,
              violation: {
                filter: 'sandbox',
                reason: bioCheck.reason,
                action: settings.sandbox.action,
                muteMinutes: 60,
              },
            });
            return;
          }
        }
      } catch {
        /* bio недоступен — пропускаем */
      }
      try {
        await saveTrust(chatId, from.id, trust);
      } catch {
        /* ignore */
      }
    }

    // 3) Усиленные проверки сообщения новичка
    const sb = analyzeSandboxMessage(msg, settings);
    if (sb.hit) {
      await applyViolation({
        api: ctx.api,
        chatId,
        chat,
        settings,
        message: msg,
        user: from,
        violation: {
          filter: 'sandbox',
          reason: sb.reason,
          action: settings.sandbox.action,
          muteMinutes: 60,
        },
      });
      return;
    }
  }

  let violation = null;
  try {
    violation = await runFilters({ msg, chatId, userId: from.id, settings });
  } catch (error) {
    console.warn('[filters]', error?.message || error);
    return;
  }
  if (violation) {
    try {
      await applyViolation({ api: ctx.api, chatId, chat, settings, message: msg, user: from, violation });
    } catch (error) {
      console.warn('[applyViolation]', error?.message || error);
    }
    return;
  }

  // Сообщение прошло все проверки — увеличиваем счётчик доверия в песочнице
  if (inSandbox) {
    try {
      trust.count = (Number(trust.count) || 0) + 1;
      if (trust.count >= (Number(settings.sandbox.messagesToTrust) || 3)) trust.trusted = true;
      await saveTrust(chatId, from.id, trust);
    } catch (error) {
      console.warn('[trust]', error?.message || error);
    }
  }
}
