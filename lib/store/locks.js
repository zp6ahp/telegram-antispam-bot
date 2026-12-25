import { kvSetNX, kvCompareAndDel } from './primitives.js';

/** Короткая распределённая блокировка для read-modify-write операций (SET NX + TTL). */
export const LOCK_TIMEOUT_CODE = 'LOCK_TIMEOUT';

/** @param {any} error @returns {boolean} */
export function isLockTimeout(error) {
  return error?.code === LOCK_TIMEOUT_CODE;
}

/**
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} fn
 * @param {{ ttlSec?: number, waitMs?: number }} [options]
 * @returns {Promise<T>}
 */
export async function withLock(key, fn, { ttlSec = 10, waitMs = 2500 } = {}) {
  const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + waitMs;
  let acquired = false;
  let storageError = false;
  for (;;) {
    try {
      acquired = await kvSetNX(key, token, ttlSec);
    } catch {
      // Хранилище недоступно — не ждём впустую, fn сам вернёт/пробросит ошибку.
      storageError = true;
      break;
    }
    if (acquired || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 30 + Math.floor(Math.random() * 40)));
  }
  if (!acquired && !storageError) {
    const error = /** @type {Error & { code?: string }} */ (new Error(`Не удалось получить блокировку ${key} за ${waitMs} мс`));
    error.code = LOCK_TIMEOUT_CODE;
    throw error;
  }
  try {
    return await fn();
  } finally {
    if (acquired) {
      try {
        await kvCompareAndDel(key, token);
      } catch {
        /* ignore */
      }
    }
  }
}
