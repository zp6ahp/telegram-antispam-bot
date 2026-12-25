import { tg } from '../telegram.ts';
import { bumpStats } from '../chatdata.ts';
import { getSettings } from '../settings-store.ts';
import { restorePermissions, logEvent } from '../moderation.ts';
import { fullName } from '../format.ts';
import { startTrustForNewMember } from '../sandbox.ts';
import { updateCaptchaMap } from './store.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';

/**
 * @param {{ api: AsbTelegramApi, chatId: any, chatTitle: string, user: AsbTelegramUser, data: string, settings?: AsbSettings | null }} input
 * @returns {Promise<AsbCaptchaCallbackResult>}
 */
export async function handleCaptchaCallback({
  api,
  chatId,
  chatTitle,
  user,
  data,
  settings: preloadedSettings = null,
}: {
  api: AsbTelegramApi;
  chatId: any;
  chatTitle: string;
  user: AsbTelegramUser;
  data: string;
  settings?: AsbSettings | null;
}): Promise<AsbCaptchaCallbackResult> {
  const parts = String(data || '').split(':');
  const ownerId = Number(parts[1]);
  const idx = Number(parts[2]);

  const settings = preloadedSettings || (await getSettings(chatId));
  const locale = settingsLocale(settings);

  if (!Number.isFinite(ownerId) || !Number.isFinite(idx)) {
    return { answer: t(locale, 'bot.captcha.invalidButton'), alert: false };
  }
  if (Number(user.id) !== ownerId) {
    return { answer: t(locale, 'bot.captcha.notYours'), alert: false };
  }

  const key = String(ownerId);
  // Капча отключена или модерация выключена — не наказываем, просто снимаем ограничения.
  if (!settings.enabled || !settings.captcha?.enabled) {
    const removed = await updateCaptchaMap(chatId, (map) => {
      const rec = map[key];
      if (!rec) return null;
      delete map[key];
      return rec;
    });
    if (removed) {
      const restore = await restorePermissions(api, chatId, user.id);
      if (!restore.ok) {
        await updateCaptchaMap(chatId, (map) => {
          if (!map[key]) map[key] = removed;
        });
        return {
          answer: t(locale, 'bot.captcha.restoreFailed'),
          alert: true,
          error: restore.error,
        };
      }
      const removedMessageId = removed.messageId;
      if (removedMessageId) await tg(() => api.deleteMessage(chatId, removedMessageId));
    }
    return { answer: t(locale, 'bot.captcha.disabledByAdmin'), alert: false };
  }
  const outcome = (await updateCaptchaMap(chatId, (map) => {
    const rec = map[key];
    if (!rec) return { answer: t(locale, 'bot.captcha.inactive'), alert: false };
    if (rec.exp <= Date.now()) return { answer: t(locale, 'bot.captcha.expired'), alert: true, expired: true };
    if (!Array.isArray(rec.opts) || rec.opts[idx] === undefined) {
      return { answer: t(locale, 'bot.captcha.invalidOption'), alert: false };
    }
    if (idx !== rec.ans) {
      return { answer: t(locale, 'bot.captcha.wrong'), alert: true };
    }
    delete map[key];
    return { rec };
  })) as AsbCaptchaCallbackResult;
  if (!outcome.rec) return outcome;
  const rec = outcome.rec;

  const restore = await restorePermissions(api, chatId, user.id);
  if (!restore.ok) {
    // Не удалось снять ограничения — возвращаем капчу, чтобы можно было повторить.
    await updateCaptchaMap(chatId, (map) => {
      if (!map[key]) map[key] = rec;
    });
    return {
      answer: t(locale, 'bot.captcha.restoreFailed'),
      alert: true,
      error: restore.error,
    };
  }
  const recMessageId = rec.messageId;
  if (recMessageId) {
    await tg(() => api.deleteMessage(chatId, recMessageId));
  }

  await bumpStats(chatId, { captchaPass: 1 });
  if (settings.sandbox?.enabled) {
    try {
      await startTrustForNewMember(chatId, user, settings);
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      console.warn('[sandbox] start trust failed:', e?.message || error);
    }
  }
  await logEvent({
    api,
    chatId,
    chatTitle,
    settings,
    entry: {
      type: 'captcha_pass',
      userId: user.id,
      userName: fullName(user, locale),
      by: t(locale, 'log.by.captcha'),
    },
  });

  return { answer: t(locale, 'bot.captcha.passed'), alert: false, passed: true };
}
