import { kvSetNX, kvCompareAndDel } from './primitives.js';

/** Короткая распределённая блокировка для read-modify-write операций (SET NX + TTL). */
export async function withLock(key, fn, { ttlSec = 10, waitMs = 1500 } = {}) {
  const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + waitMs;
  let acquired = false;
  for (;;) {
    try {
      acquired = await kvSetNX(key, token, ttlSec);
    } catch {
      // Хранилище недоступно — не ждём впустую, fn сам вернёт/пробросит ошибку.
      break;
    }
    if (acquired || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 30 + Math.floor(Math.random() * 40)));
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
