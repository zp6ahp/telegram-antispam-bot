import { kvGet, kvIncr, kvExpire, kvDel } from './store.ts';

interface RateLimitEntry {
  count: number;
  exp: number;
}

const mem: Map<string, RateLimitEntry> =
  (globalThis.__asbRateLimit as Map<string, RateLimitEntry> | undefined) ||
  (globalThis.__asbRateLimit = new Map<string, RateLimitEntry>());

function memGet(key: string): number {
  const e = mem.get(key);
  if (!e) return 0;
  if (e.exp <= Date.now()) {
    mem.delete(key);
    return 0;
  }
  return e.count;
}

const MEM_MAX_KEYS = 5000;

function pruneMem(): void {
  if (mem.size < MEM_MAX_KEYS) return;
  const now = Date.now();
  for (const [key, entry] of mem) if (entry.exp <= now) mem.delete(key);
  if (mem.size >= MEM_MAX_KEYS) {
    const oldest = mem.keys().next().value;
    if (oldest !== undefined) mem.delete(oldest);
  }
}

function failClosed(): boolean {
  const flag = process.env.RATE_LIMIT_FAIL_CLOSED;
  if (flag === '1') return true;
  if (flag === '0') return false;
  // В production по умолчанию fail-closed: при недоступности Redis login/setup
  // блокируются, а не переходят на локальный memory-fallback.
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

function memHit(key: string, windowSec: number): number {
  pruneMem();
  const now = Date.now();
  let e = mem.get(key);
  if (!e || e.exp <= now) {
    e = { count: 0, exp: now + windowSec * 1000 };
    mem.set(key, e);
  }
  e.count++;
  return e.count;
}

/** IP клиента из заголовков прокси (Vercel/Cloudflare) или fallback. */
export function getClientIp(req: Request): string {
  return (
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  );
}

/** Текущее значение счётчика попыток (Redis + локальный fallback). */
export async function getRateLimit(key: string): Promise<number> {
  pruneMem();
  try {
    const redisCount = Number(await kvGet(key)) || 0;
    return Math.max(redisCount, memGet(key));
  } catch {
    return failClosed() ? Number.MAX_SAFE_INTEGER : memGet(key);
  }
}

/** Увеличивает счётчик и выставляет TTL окна при первом инкременте. */
export async function hitRateLimit(key: string, windowSec: number): Promise<number> {
  try {
    const n = await kvIncr(key);
    if (n === 1) {
      try {
        await kvExpire(key, windowSec);
      } catch (error) {
        // Не оставляем счётчик без TTL: компенсируем инкремент и уходим в fallback.
        try {
          await kvDel(key);
        } catch {
          /* ignore compensation failure */
        }
        throw error;
      }
    }
    mem.delete(key);
    return n;
  } catch {
    return failClosed() ? Number.MAX_SAFE_INTEGER : memHit(key, windowSec);
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  mem.delete(key);
  try {
    await kvDel(key);
  } catch {
    /* ignore */
  }
}
