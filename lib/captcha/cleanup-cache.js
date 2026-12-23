import { kvGet, kvSet, kvDel, kvIncr } from '../store.js';

const cache =
  globalThis.__asbCaptchaCleanupCache ||
  (globalThis.__asbCaptchaCleanupCache = new Map());
const metrics =
  globalThis.__asbCaptchaCleanupMetrics ||
  (globalThis.__asbCaptchaCleanupMetrics = { published: 0, consumed: 0 });

export function getCaptchaCleanupMetrics() {
  return { published: metrics.published, consumed: metrics.consumed };
}

export function resetCaptchaCleanupMetrics() {
  metrics.published = 0;
  metrics.consumed = 0;
}

/** Читает метрики: в распределённом режиме — из Redis-счётчиков, иначе локальные. */
export async function readCaptchaCleanupMetrics() {
  if (!distributedEnabled()) return getCaptchaCleanupMetrics();
  try {
    const [published, consumed] = await Promise.all([
      kvGet(METRICS_PUBLISHED_KEY),
      kvGet(METRICS_CONSUMED_KEY),
    ]);
    return { published: Number(published) || 0, consumed: Number(consumed) || 0 };
  } catch {
    return getCaptchaCleanupMetrics();
  }
}

export const CAPTCHA_CLEANUP_CACHE_MS = 15000;
const INVALIDATION_TTL_SEC = 60;
const METRICS_PUBLISHED_KEY = 'captcha:cleanup:metrics:published';
const METRICS_CONSUMED_KEY = 'captcha:cleanup:metrics:consumed';

function distributedEnabled() {
  return process.env.CAPTCHA_CLEANUP_DISTRIBUTED === '1';
}

function invalidationKey(chatId) {
  return `captcha:cleanup:invalidate:${String(chatId)}`;
}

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

/** Сбрасывает локальный кэш для чата. */
export function invalidateCaptchaCleanupCache(chatId) {
  cache.delete(String(chatId));
}

/** Сбрасывает локальный кэш и (в распределённом режиме) публикует флаг в Redis. */
export async function publishCaptchaCleanupInvalidation(chatId) {
  invalidateCaptchaCleanupCache(chatId);
  if (!distributedEnabled()) return;
  try {
    await kvSet(invalidationKey(chatId), String(Date.now()), INVALIDATION_TTL_SEC);
    metrics.published++;
    try {
      await kvIncr(METRICS_PUBLISHED_KEY);
    } catch {
      /* ignore metrics write failure */
    }
  } catch {
    /* ignore invalidation publish failure */
  }
}

/** Проверяет и сбрасывает распределённый флаг инвалидации (только при CAPTCHA_CLEANUP_DISTRIBUTED=1). */
export async function consumeCaptchaCleanupInvalidation(chatId) {
  if (!distributedEnabled()) return false;
  try {
    const value = await kvGet(invalidationKey(chatId));
    if (!value) return false;
    await kvDel(invalidationKey(chatId));
    metrics.consumed++;
    try {
      await kvIncr(METRICS_CONSUMED_KEY);
    } catch {
      /* ignore metrics write failure */
    }
    console.warn('[captcha] distributed cleanup invalidation consumed:', chatId, 'total:', metrics.consumed);
    return true;
  } catch {
    return false;
  }
}

export function clearCaptchaCleanupCache() {
  cache.clear();
}
