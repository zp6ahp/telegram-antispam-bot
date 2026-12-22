import { kvGet, kvIncr, kvExpire, kvDel } from './store.js';

const mem = globalThis.__asbRateLimit || (globalThis.__asbRateLimit = new Map());

function memGet(key) {
  const e = mem.get(key);
  if (!e) return 0;
  if (e.exp <= Date.now()) {
    mem.delete(key);
    return 0;
  }
  return e.count;
}

function memHit(key, windowSec) {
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
export function getClientIp(req) {
  return (
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  );
}

/** Текущее значение счётчика попыток; при недоступности хранилища — 0. */
export async function getRateLimit(key) {
  try {
    const redisCount = Number(await kvGet(key)) || 0;
    return Math.max(redisCount, memGet(key));
  } catch {
    return memGet(key);
  }
}

/** Увеличивает счётчик и выставляет TTL окна при первом инкременте. */
export async function hitRateLimit(key, windowSec) {
  try {
    const n = await kvIncr(key);
    if (n === 1) await kvExpire(key, windowSec);
    mem.delete(key);
    return n;
  } catch {
    return memHit(key, windowSec);
  }
}

export async function clearRateLimit(key) {
  mem.delete(key);
  try {
    await kvDel(key);
  } catch {
    /* ignore */
  }
}
