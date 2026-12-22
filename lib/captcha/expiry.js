import { tg } from '../telegram.js';
import { bumpStats } from '../chatdata.js';
import { getSettings } from '../settings-store.js';
import { restorePermissions, executePunishment, logEvent } from '../moderation.js';
import { getCaptchaMap, updateCaptchaMap } from './store.js';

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
        // Не удалось снять ограничения — возвращаем запись, чтобы повторить позже.
        await updateCaptchaMap(chatId, (map) => {
          if (!map[uid]) map[uid] = rec;
        });
        console.warn('[captcha] restorePermissions failed:', chatId, userId, res.error);
        continue;
      }
    } else {
      res = await executePunishment(api, chatId, userId, failAction);
      if (!res.ok) {
        await updateCaptchaMap(chatId, (map) => {
          if (!map[uid]) map[uid] = rec;
        });
        console.warn('[captcha] punishment failed:', chatId, userId, failAction, res.error);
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
