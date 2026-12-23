import { kvGet, kvSet, kvDel, kvIncr, kvExpire } from '../store.js';

const cache =
  globalThis.__asbCaptchaCleanupCache ||
  (globalThis.__asbCaptchaCleanupCache = new Map());
const metrics =
  globalThis.__asbCaptchaCleanupMetrics ||
  (globalThis.__asbCaptchaCleanupMetrics = { published: 0, consumed: 0 });

export const CAPTCHA_CLEANUP_CACHE_MS = 15000;
export const CAPTCHA_METRICS_TTL_SEC = 7 * 24 * 3600;
const INVALIDATION_TTL_SEC = 60;

function distributedEnabled() {
  return process.env.CAPTCHA_CLEANUP_DISTRIBUTED === '1';
}

function invalidationKey(chatId) {
  return `captcha:cleanup:invalidate:${String(chatId)}`;
}

/** Ключ суточного бакета метрик (автоматическая ротация по дате + TTL 7 дней). */
export function captchaMetricsKey(kind, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  return `captcha:cleanup:metrics:${day}:${kind}`;
}

async function incrMetric(kind) {
  try {
    const key = captchaMetricsKey(kind);
    await kvIncr(key);
    await kvExpire(key, CAPTCHA_METRICS_TTL_SEC);
  } catch {
    /* ignore metrics write failure */
  }
}

export function getCaptchaCleanupMetrics() {
  return { published: metrics.published, consumed: metrics.consumed };
}

export function resetCaptchaCleanupMetrics() {
  metrics.published = 0;
  metrics.consumed = 0;
}

/** Читает метрики: в распределённом режиме — из суточных Redis-счётчиков, иначе локальные. */
export async function readCaptchaCleanupMetrics() {
  if (!distributedEnabled()) return getCaptchaCleanupMetrics();
  try {
    const [published, consumed] = await Promise.all([
      kvGet(captchaMetricsKey('published')),
      kvGet(captchaMetricsKey('consumed')),
    ]);
    return { published: Number(published) || 0, consumed: Number(consumed) || 0 };
  } catch {
    return getCaptchaCleanupMetrics();
  }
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
    await incrMetric('published');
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
    await incrMetric('consumed');
    console.warn('[captcha] distributed cleanup invalidation consumed:', chatId, 'total:', metrics.consumed);
    return true;
  } catch {
    return false;
  }
}

export function clearCaptchaCleanupCache() {
  cache.clear();
}
