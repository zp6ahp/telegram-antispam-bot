import { tg } from '../telegram.js';
import { bumpStats } from '../chatdata.js';
import { getSettings } from '../settings-store.js';
import { restorePermissions, executePunishment, logEvent } from '../moderation.js';
import { getCaptchaMap, updateCaptchaMap } from './store.js';

const RETRY_BASE_MS = 60 * 1000;
const RETRY_MAX_MS = 30 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 5;

function retryDelay(attempts) {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1), RETRY_MAX_MS);
}

/**
 * Завершает просроченные капчи: кикает/банит (или просто размучивает) тех,
 * кто не прошёл проверку. Вызывается лениво при каждом обновлении и из /api/cron.
 */
export async function processExpiredCaptchas({ api, chatId, chatTitle, settings }) {
  const initial = await getCaptchaMap(chatId);
  const now = Date.now();
  const expiredIds = Object.keys(initial).filter((id) => initial[id] && initial[id].exp <= now);
  if (!expiredIds.length) return 0;

  let processed = 0;
  for (const uid of expiredIds) {
    const rec = await updateCaptchaMap(chatId, (map) => {
      const current = map[uid];
      if (!current || current.exp > Date.now()) return null;
      if (current.retryAfter && current.retryAfter > Date.now()) return null;
      delete map[uid];
      return current;
    });
    if (!rec) continue;

    const userId = Number(uid);
    const failAction = settings?.captcha?.failAction || 'kick';
    let res = { ok: true };
    if (failAction === 'none') {
      res = await restorePermissions(api, chatId, userId);
      if (!res.ok) {
        // Не удалось снять ограничения — возвращаем запись с backoff, чтобы повторить позже.
        const attempts = (Number(rec.attempts) || 0) + 1;
        if (attempts < MAX_RETRY_ATTEMPTS) {
          const delayed = { ...rec, attempts, retryAfter: Date.now() + retryDelay(attempts) };
          await updateCaptchaMap(chatId, (map) => {
            if (!map[uid]) map[uid] = delayed;
          });
          console.warn('[captcha] restorePermissions failed:', chatId, userId, res.error);
        } else {
          console.error('[captcha] giving up restorePermissions after', attempts, 'attempts:', chatId, userId, res.error);
          try {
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
                reason: 'Не удалось снять ограничения после капчи (исчерпаны попытки)',
                error: String(res.error || 'unknown').slice(0, 300),
              },
            });
          } catch {
            /* ignore notification failure */
          }
        }
        continue;
      }
    } else {
      res = await executePunishment(api, chatId, userId, failAction);
      if (!res.ok) {
        const attempts = (Number(rec.attempts) || 0) + 1;
        if (attempts < MAX_RETRY_ATTEMPTS) {
          const delayed = { ...rec, attempts, retryAfter: Date.now() + retryDelay(attempts) };
          await updateCaptchaMap(chatId, (map) => {
            if (!map[uid]) map[uid] = delayed;
          });
          console.warn('[captcha] punishment failed:', chatId, userId, failAction, res.error);
        } else {
          console.error('[captcha] giving up punishment after', attempts, 'attempts:', chatId, userId, failAction, res.error);
          try {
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
                reason: `Не удалось применить наказание «${failAction}» за капчу (исчерпаны попытки)`,
                error: String(res.error || 'unknown').slice(0, 300),
              },
            });
          } catch {
            /* ignore notification failure */
          }
        }
        continue;
      }
      await bumpStats(chatId, { punishments: 1 });
    }
    await bumpStats(chatId, { captchaFail: 1 });
    if (rec.messageId) await tg(api.deleteMessage(chatId, rec.messageId));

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
        reason: failAction === 'none' ? 'Не прошёл капчу (ограничения сняты)' : 'Не прошёл проверку капчей',
        ...(res?.ok === false ? { error: res.error } : {}),
      },
    });
    processed++;
  }
  return processed;
}
