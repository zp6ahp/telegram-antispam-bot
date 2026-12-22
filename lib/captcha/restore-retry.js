import { restorePermissions } from '../moderation.js';
import { updateCaptchaMap } from './store.js';

/**
 * Пытается снять ограничения после сбоя отправки капчи.
 * Если restore не удался — сохраняет запись restoreOnly для cron/ленивой очистки.
 */
export async function restoreAfterCaptchaSendFailure({ api, chatId, userId, rec, key, sendError }) {
  let restoreRes = { ok: false, error: 'restore не выполнен' };
  try {
    restoreRes = await restorePermissions(api, chatId, userId);
  } catch (error) {
    restoreRes = { ok: false, error: String(error?.message || error) };
  }
  console.warn('[captcha] sendMessage failed:', sendError);
  if (!restoreRes?.ok) {
    console.error(
      '[captcha] restore after send failure failed:',
      chatId,
      userId,
      restoreRes?.error || 'unknown'
    );
    try {
      await updateCaptchaMap(chatId, (map) => {
        if (!map[key]) {
          map[key] = {
            ...rec,
            exp: Date.now() - 1,
            retryAfter: 0,
            attempts: 0,
            restoreOnly: true,
            messageId: 0,
          };
        }
      });
    } catch (error) {
      console.warn('[captcha] save restore retry failed:', chatId, userId, error?.message || error);
    }
  }
  return restoreRes;
}
