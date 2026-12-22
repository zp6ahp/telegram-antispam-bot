import { tg } from '../../telegram.js';
import { applyViolation } from '../../moderation.js';
import { checkSpamDb } from '../../spamdb.js';
import { saveTrust, analyzeSandboxMessage, analyzeBio } from '../../sandbox.js';

/**
 * Усиленные проверки сообщения новичка в песочнице:
 * повторная проверка CAS/LOLS, bio на первом сообщении и анализ самого сообщения.
 * Возвращает true, если нарушение найдено и обработано.
 */
export async function handleSandboxMessage({ api, chat, chatId, settings, msg, user, trust }) {
  // 1) Повторная проверка по внешним базам (ловим «спящих» спамеров)
  if (settings.spamDb?.enabled && settings.spamDb.inSandbox) {
    try {
      const hit = await checkSpamDb(user.id, settings);
      if (hit.hit) {
        await applyViolation({
          api,
          chatId,
          chat,
          settings,
          message: msg,
          user,
          violation: {
            filter: 'spamDb',
            reason: hit.reason || 'Пользователь в базе спамеров',
            action: settings.spamDb.action || 'ban',
            muteMinutes: 60,
          },
        });
        return true;
      }
    } catch (error) {
      console.warn('[spamdb sandbox]', error?.message || error);
    }
  }

  // 2) Описание профиля (bio) на первом сообщении — один раз
  if (settings.sandbox.checkBio && !trust.bioChecked && Number(trust.count || 0) === 0) {
    trust.bioChecked = true;
    try {
      const bioRes = await tg(api.getChat(user.id));
      if (bioRes.ok && bioRes.result?.bio) {
        const bioCheck = analyzeBio(bioRes.result.bio, settings);
        if (bioCheck.hit) {
          await saveTrust(chatId, user.id, trust);
          await applyViolation({
            api,
            chatId,
            chat,
            settings,
            message: msg,
            user,
            violation: {
              filter: 'sandbox',
              reason: bioCheck.reason,
              action: settings.sandbox.action,
              muteMinutes: 60,
            },
          });
          return true;
        }
      }
    } catch {
      /* bio недоступен — пропускаем */
    }
    try {
      await saveTrust(chatId, user.id, trust);
    } catch {
      /* ignore */
    }
  }

  // 3) Усиленные проверки сообщения новичка
  const sb = analyzeSandboxMessage(msg, settings);
  if (sb.hit) {
    await applyViolation({
      api,
      chatId,
      chat,
      settings,
      message: msg,
      user,
      violation: {
        filter: 'sandbox',
        reason: sb.reason,
        action: settings.sandbox.action,
        muteMinutes: 60,
      },
    });
    return true;
  }
  return false;
}

/** Увеличивает счётчик доверия новичка после чистого сообщения. */
export async function advanceTrust({ chatId, user, settings, trust }) {
  try {
    trust.count = (Number(trust.count) || 0) + 1;
    if (trust.count >= (Number(settings.sandbox.messagesToTrust) || 3)) trust.trusted = true;
    await saveTrust(chatId, user.id, trust);
  } catch (error) {
    console.warn('[trust]', error?.message || error);
  }
}
