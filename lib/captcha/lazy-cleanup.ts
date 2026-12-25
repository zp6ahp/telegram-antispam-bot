import type { AsbProcessExpiredFn, AsbSettings, AsbTelegramApi, AsbTelegramChat } from '@/types/domain.ts';
import { getCaptchaMap } from './store.ts';
import { getSettings } from '../settings-store.ts';
import { getApi } from '../telegram.ts';
import { processExpiredCaptchas } from './expiry.ts';
import {
  shouldCheckCaptchaCleanup,
  markCaptchaCleanupChecked,
  invalidateCaptchaCleanupCache,
  consumeCaptchaCleanupInvalidation,
  CAPTCHA_CLEANUP_CACHE_MS,
} from './cleanup-cache.ts';

/**
 * Ленивая очистка просроченных капч с локальным кэшем:
 * если карта пуста или просроченных записей нет — не читаем настройки и не запускаем обработку.
 */
/**
 * @param {{ chat: AsbTelegramChat | null | undefined, api?: AsbTelegramApi | null, processExpired?: AsbProcessExpiredFn }} input
 * @returns {Promise<number>}
 */
export async function cleanupExpiredCaptchasIfNeeded({
  chat,
  api = null,
  processExpired = processExpiredCaptchas,
}: {
  chat: AsbTelegramChat | null | undefined;
  api?: AsbTelegramApi | null;
  processExpired?: AsbProcessExpiredFn;
}): Promise<number> {
  const chatId = chat?.id;
  if (!chatId) return 0;
  const invalidated = await consumeCaptchaCleanupInvalidation(chatId);
  if (!shouldCheckCaptchaCleanup(chatId) && !invalidated) return 0;
  invalidateCaptchaCleanupCache(chatId);

  const now = Date.now();
  const map = await getCaptchaMap(chatId);
  const records = Object.values(map).filter(Boolean);
  const expired = records.some(
    (rec) => rec.exp <= now && (!rec.retryAfter || rec.retryAfter <= now)
  );
  if (!expired) {
    let next = now + CAPTCHA_CLEANUP_CACHE_MS;
    for (const rec of records) {
      const t = Math.max(Number(rec.exp) || 0, Number(rec.retryAfter) || 0);
      if (t > now && t < next) next = t;
    }
    markCaptchaCleanupChecked(chatId, next + 50);
    return 0;
  }

  const settings = await getSettings(chatId);
  const captchaSettings: AsbSettings =
    settings.enabled && settings.captcha?.enabled
      ? settings
      : { ...settings, captcha: { ...settings.captcha, failAction: 'none' } };
  const count = await processExpired({
    api: api || (await getApi()),
    chatId,
    chatTitle: chat.title || '',
    settings: captchaSettings,
  });
  markCaptchaCleanupChecked(chatId, Date.now() + 1000);
  return count;
}
