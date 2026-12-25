// @ts-check
import { kvSetNX, kvCompareAndDel, kvCompareAndExpire } from '../store.js';

export const ADS_LOCK_KEY = 'ads:lock';
export const ADS_LOCK_TTL_SEC = 120;

/** @param {number} ms @returns {Promise<void>} */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Захватывает глобальную блокировку рекламных операций.
 * При ошибке Redis ошибка пробрасывается (fail-closed), а не игнорируется.
 * @param {number} [waitMs]
 * @returns {Promise<string|null>} токен блокировки или null, если не дождались
 */
export async function acquireAdsLock(waitMs = 0) {
  const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + Math.max(0, waitMs);
  for (;;) {
    const ok = await kvSetNX(ADS_LOCK_KEY, token, ADS_LOCK_TTL_SEC);
    if (ok) return token;
    if (Date.now() >= deadline) return null;
    await sleep(100);
  }
}

/** @param {string|null|undefined} token @returns {Promise<void>} */
export async function releaseAdsLock(token) {
  if (!token) return;
  try {
    await kvCompareAndDel(ADS_LOCK_KEY, token);
  } catch {
    /* ignore */
  }
}

/** @param {string|null|undefined} token @returns {Promise<void>} */
export async function refreshAdsLock(token) {
  if (!token) return;
  try {
    await kvCompareAndExpire(ADS_LOCK_KEY, token, ADS_LOCK_TTL_SEC);
  } catch {
    /* ignore */
  }
}
