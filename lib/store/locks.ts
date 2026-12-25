import { kvSetNX, kvCompareAndDel } from './primitives.ts';

/** Короткая распределённая блокировка для read-modify-write операций (SET NX + TTL). */
export const LOCK_TIMEOUT_CODE = 'LOCK_TIMEOUT';

export function isLockTimeout(error: unknown): boolean {
  return Boolean(
    error && typeof error === 'object' && (error as { code?: unknown }).code === LOCK_TIMEOUT_CODE
  );
}

export async function withLock<T>(
  key: string,
  fn: () => Promise<T>,
  { ttlSec = 10, waitMs = 2500 }: { ttlSec?: number; waitMs?: number } = {}
): Promise<T> {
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
    const error = new Error(`Не удалось получить блокировку ${key} за ${waitMs} мс`) as Error & {
      code?: string;
    };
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
