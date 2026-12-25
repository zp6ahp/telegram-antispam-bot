import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramChat, AsbTelegramMessage, AsbTelegramUser, AsbTrustRecord } from '@/types/domain.ts';
import { tg } from '../../telegram.ts';
import { applyViolation } from '../../moderation.ts';
import { checkSpamDb } from '../../spamdb.ts';
import { saveTrust, analyzeSandboxMessage, analyzeBio } from '../../sandbox.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';
import { errorMessage } from '../../errors.ts';
import { logger } from '../../logger.ts';

/**
 * Усиленные проверки сообщения новичка в песочнице:
 * повторная проверка CAS/LOLS, bio на первом сообщении и анализ самого сообщения.
 * Возвращает true, если нарушение найдено и обработано.
 */

export async function handleSandboxMessage({
  api,
  chat,
  chatId,
  settings,
  msg,
  user,
  trust,
}: {
  api: AsbTelegramApi;
  chat: AsbTelegramChat;
  chatId: AsbChatId;
  settings: AsbSettings;
  msg: AsbTelegramMessage;
  user: AsbTelegramUser;
  trust: AsbTrustRecord;
}): Promise<boolean> {
  const locale = settingsLocale(settings);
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
            reason: hit.reason || t(locale, 'mod.reason.spamDbDefault'),
            action: settings.spamDb.action || 'ban',
            muteMinutes: 60,
          },
        });
        return true;
      }
    } catch (error) {
      logger.warn('[spamdb sandbox]', errorMessage(error));
    }
  }

  // 2) Описание профиля (bio) на первом сообщении — один раз
  if (settings.sandbox.checkBio && !trust.bioChecked && Number(trust.count || 0) === 0) {
    trust.bioChecked = true;
    try {
      const bioRes = await tg(() => api.getChat(user.id));
      if (bioRes.ok && bioRes.result?.bio) {
        const bioCheck = analyzeBio(bioRes.result.bio, settings, locale);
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
  const sb = analyzeSandboxMessage(msg, settings, locale);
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
