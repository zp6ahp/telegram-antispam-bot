const cache =
  globalThis.__asbCaptchaCleanupCache ||
  (globalThis.__asbCaptchaCleanupCache = new Map());

export const CAPTCHA_CLEANUP_CACHE_MS = 15000;

/** Пора ли проверять карту капч чата (локальный кэш «проверено недавно»). */
export function shouldCheckCaptchaCleanup(chatId, now = Date.now()) {
  const until = cache.get(String(chatId)) || 0;
  return until <= now;
}

/** Запоминает, что до указанного момента проверять чат не нужно. */
export function markCaptchaCleanupChecked(chatId, until) {
  const id = String(chatId);
  if (!until || until <= Date.now()) cache.delete(id);
  else cache.set(id, until);
}

/** Сбрасывает кэш для чата (например, после изменения карты капч). */
export function invalidateCaptchaCleanupCache(chatId) {
  cache.delete(String(chatId));
}

export function clearCaptchaCleanupCache() {
  cache.clear();
}
