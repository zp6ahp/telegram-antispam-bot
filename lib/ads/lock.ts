// @ts-check
import { kvSetNX, kvCompareAndDel, kvCompareAndExpire } from '../store.ts';

export const ADS_LOCK_KEY = 'ads:lock';
export const ADS_LOCK_TTL_SEC = 120;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Захватывает глобальную блокировку рекламных операций.
 * При ошибке Redis ошибка пробрасывается (fail-closed), а не игнорируется.
 */
export async function acquireAdsLock(waitMs = 0): Promise<string | null> {
  const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + Math.max(0, waitMs);
  for (;;) {
    const ok = await kvSetNX(ADS_LOCK_KEY, token, ADS_LOCK_TTL_SEC);
    if (ok) return token;
    if (Date.now() >= deadline) return null;
    await sleep(100);
  }
}

export async function releaseAdsLock(token: string | null | undefined): Promise<void> {
  if (!token) return;
  try {
    await kvCompareAndDel(ADS_LOCK_KEY, token);
  } catch {
    /* ignore */
  }
}

export async function refreshAdsLock(token: string | null | undefined): Promise<void> {
  if (!token) return;
  try {
    await kvCompareAndExpire(ADS_LOCK_KEY, token, ADS_LOCK_TTL_SEC);
  } catch {
    /* ignore */
  }
}
