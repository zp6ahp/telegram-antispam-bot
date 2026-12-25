import { kvGet, kvSet, kvDel } from '../store.ts';
import { recordCaptchaCleanupMetric } from './metrics.ts';

const cache: Map<string, number> =
  (globalThis.__asbCaptchaCleanupCache as Map<string, number> | undefined) ||
  (globalThis.__asbCaptchaCleanupCache = new Map<string, number>());

export const CAPTCHA_CLEANUP_CACHE_MS = 15000;
const INVALIDATION_TTL_SEC = 60;

function distributedEnabled(): boolean {
  return process.env.CAPTCHA_CLEANUP_DISTRIBUTED === '1';
}

function invalidationKey(chatId: any): string {
  return `captcha:cleanup:invalidate:${String(chatId)}`;
}

/** Пора ли проверять карту капч чата (локальный кэш «проверено недавно»). */
export function shouldCheckCaptchaCleanup(chatId: any, now = Date.now()): boolean {
  const until = cache.get(String(chatId)) || 0;
  return until <= now;
}

/** Запоминает, что до указанного момента проверять чат не нужно. */
export function markCaptchaCleanupChecked(chatId: any, until: any): void {
  const id = String(chatId);
  if (!until || until <= Date.now()) cache.delete(id);
  else cache.set(id, until);
}

/** Сбрасывает локальный кэш для чата. */
export function invalidateCaptchaCleanupCache(chatId: any): void {
  cache.delete(String(chatId));
}

/** Сбрасывает локальный кэш и (в распределённом режиме) публикует флаг в Redis. */
export async function publishCaptchaCleanupInvalidation(chatId: any): Promise<void> {
  invalidateCaptchaCleanupCache(chatId);
  if (!distributedEnabled()) return;
  try {
    await kvSet(invalidationKey(chatId), String(Date.now()), INVALIDATION_TTL_SEC);
    await recordCaptchaCleanupMetric('published');
  } catch {
    /* ignore invalidation publish failure */
  }
}

/** Проверяет и сбрасывает распределённый флаг инвалидации (только при CAPTCHA_CLEANUP_DISTRIBUTED=1). */
export async function consumeCaptchaCleanupInvalidation(chatId: any): Promise<boolean> {
  if (!distributedEnabled()) return false;
  try {
    const value = await kvGet(invalidationKey(chatId));
    if (!value) return false;
    await kvDel(invalidationKey(chatId));
    const total = await recordCaptchaCleanupMetric('consumed');
    console.warn('[captcha] distributed cleanup invalidation consumed:', chatId, 'total:', total);
    return true;
  } catch {
    return false;
  }
}

export function clearCaptchaCleanupCache(): void {
  cache.clear();
}
