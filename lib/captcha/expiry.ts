import { tg } from '../telegram.ts';
import { bumpStats } from '../chatdata.ts';
import { getSettings } from '../settings-store.ts';
import { restorePermissions, executePunishment, logEvent } from '../moderation.ts';
import { getCaptchaMap, updateCaptchaMap } from './store.ts';
import { notifyGivingUp } from './notify.ts';
import { CAPTCHA_MAX_RETRY_ATTEMPTS, buildRetryCaptchaRecord } from './retry-policy.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';

/**
 * @param {{ api: AsbTelegramApi, chatId: any, chatTitle: string, settings: AsbSettings, uid: string }} input
 * @returns {Promise<boolean>}
 */
async function processExpiredUser({
  api,
  chatId,
  chatTitle,
  settings,
  uid,
}: {
  api: AsbTelegramApi;
  chatId: any;
  chatTitle: string;
  settings: AsbSettings;
  uid: string;
}): Promise<boolean> {
  const locale = settingsLocale(settings);
  const rec = await updateCaptchaMap(chatId, (map) => {
    const current = map[uid];
    if (!current || current.exp > Date.now()) return null;
    if (current.retryAfter && current.retryAfter > Date.now()) return null;
    delete map[uid];
    return current;
  });
  if (!rec) return false;

  const userId = Number(uid);
  // restoreOnly — запись создана после сбоя отправки капчи: нужно только снять ограничения.
  const failAction = rec.restoreOnly ? 'none' : settings?.captcha?.failAction || 'kick';
  let res: AsbPunishResult = { ok: true };
  if (failAction === 'none') {
    res = await restorePermissions(api, chatId, userId);
    if (!res.ok) {
      const attempts = (Number(rec.attempts) || 0) + 1;
      if (attempts < CAPTCHA_MAX_RETRY_ATTEMPTS) {
        const delayed = buildRetryCaptchaRecord(rec, attempts);
        await updateCaptchaMap(chatId, (map) => {
          if (!map[uid]) map[uid] = delayed;
        });
        console.warn('[captcha] restorePermissions failed:', chatId, userId, res.error);
      } else {
        console.error('[captcha] giving up restorePermissions after', attempts, 'attempts:', chatId, userId, res.error);
        await notifyGivingUp({ api, chatId, chatTitle, settings, userId, rec, failAction, error: res.error });
      }
      return false;
    }
  } else {
    res = await executePunishment(api, chatId, userId, failAction);
    if (!res.ok) {
      const attempts = (Number(rec.attempts) || 0) + 1;
      if (attempts < CAPTCHA_MAX_RETRY_ATTEMPTS) {
        const delayed = buildRetryCaptchaRecord(rec, attempts);
        await updateCaptchaMap(chatId, (map) => {
          if (!map[uid]) map[uid] = delayed;
        });
        console.warn('[captcha] punishment failed:', chatId, userId, failAction, res.error);
      } else {
        console.error('[captcha] giving up punishment after', attempts, 'attempts:', chatId, userId, failAction, res.error);
        let fallbackNote = t(locale, 'bot.captcha.fallbackRestoreFailed');
        try {
          const restoreRes = await restorePermissions(api, chatId, userId);
          if (restoreRes?.ok) {
            fallbackNote = t(locale, 'bot.captcha.fallbackRestored');
          } else {
            fallbackNote = t(locale, 'bot.captcha.fallbackRestoreFailedWith', { error: String(restoreRes?.error || 'unknown').slice(0, 200) });
          }
        } catch (restoreError) {
          const e = restoreError as { message?: string } | null | undefined;
          fallbackNote = t(locale, 'bot.captcha.fallbackRestoreFailedWith', { error: String(e?.message || restoreError).slice(0, 200) });
        }
        await notifyGivingUp({
          api,
          chatId,
          chatTitle,
          settings,
          userId,
          rec,
          failAction,
          error: res.error,
          fallbackNote,
          locale,
        });
      }
      return false;
    }
    await bumpStats(chatId, { punishments: 1 });
  }
  await bumpStats(chatId, { captchaFail: 1 });
  const recMessageId = rec.messageId;
  if (recMessageId) await tg(() => api.deleteMessage(chatId, recMessageId));

  const freshSettings = (await getSettings(chatId)) || settings;
  await logEvent({
    api,
    chatId,
    chatTitle,
    settings: freshSettings,
    entry: {
      type: 'captcha_fail',
      userId,
      userName: rec.name || `ID ${userId}`,
      reason:
        failAction === 'none'
          ? t(locale, 'bot.captcha.failReasonNone')
          : t(locale, 'bot.captcha.failReason'),
    },
  });
  return true;
}

/**
 * Завершает просроченные капчи: кикает/банит (или просто размучивает) тех,
 * кто не прошёл проверку. Вызывается лениво при каждом обновлении и из /api/cron.
 */
/**
 * @param {{ api: AsbTelegramApi, chatId: any, chatTitle: string, settings: AsbSettings }} input
 * @returns {Promise<number>}
 */
export async function processExpiredCaptchas({
  api,
  chatId,
  chatTitle,
  settings,
}: {
  api: AsbTelegramApi;
  chatId: any;
  chatTitle: string;
  settings: AsbSettings;
}): Promise<number> {
  const initial = await getCaptchaMap(chatId);
  const now = Date.now();
  const expiredIds = Object.keys(initial).filter((id) => initial[id] && initial[id].exp <= now);
  if (!expiredIds.length) return 0;

  let processed = 0;
  for (const uid of expiredIds) {
    try {
      if (await processExpiredUser({ api, chatId, chatTitle, settings, uid })) processed++;
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      console.warn('[captcha] expired user processing failed:', chatId, uid, e?.message || error);
    }
  }
  return processed;
}
