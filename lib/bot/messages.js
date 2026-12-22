import { getSettings } from '../settings-store.js';
import { bumpStats } from '../chatdata.js';
import { tg, isExempt } from '../telegram.js';
import { runFilters, applyViolation } from '../moderation.js';
import { getPendingCaptcha } from '../captcha.js';
import { getTrust, advanceTrust } from '../sandbox.js';
import { handleNewMember } from './join.js';
import { handleChatMigration } from './messages/migration.js';
import { handleChannelSender } from './messages/channel-sender.js';
import { handleSandboxMessage } from './messages/sandbox.js';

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
  if (await handleChannelSender({ api: ctx.api, chat, chatId, settings, msg })) return;

  const from = msg.from;
  if (!from || from.is_bot) return;

  // Редактирование сообщения проверяем фильтрами, но не накручиваем статистику,
  // доверие песочницы и счётчики флуда/дубликатов.
  const isEdited = Boolean(msg.edit_date || ctx.editedMessage);

  // Независимые чтения (капча, права, песочница) выполняем параллельно.
  const trustPromise = settings.sandbox?.enabled
    ? getTrust(chatId, from.id).catch(() => null)
    : Promise.resolve(null);
  const pendingPromise = settings.captcha.enabled
    ? getPendingCaptcha(chatId, from.id)
    : Promise.resolve(null);
  const exemptPromise = isExempt(settings, chatId, from.id);
  const [pending, exempt, trust] = await Promise.all([pendingPromise, exemptPromise, trustPromise]);

  // Новый участник ещё не прошёл капчу — его сообщения удаляем
  if (pending) {
    if (!pending.expired) {
      await tg(() => ctx.api.deleteMessage(chatId, msg.message_id));
    }
    return;
  }

  if (exempt) return;

  if (!isEdited) await bumpStats(chatId, { messages: 1 });

  const inSandbox = Boolean(trust && !trust.trusted);

  if (inSandbox) {
    if (await handleSandboxMessage({ api: ctx.api, chat, chatId, settings, msg, user: from, trust })) {
      return;
    }
  }

  let violation = null;
  try {
    violation = await runFilters({ msg, chatId, userId: from.id, settings, trackCounters: !isEdited });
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
  if (inSandbox && !isEdited) {
    await advanceTrust({ chatId, user: from, settings, trust });
  }
}
