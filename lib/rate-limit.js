import { kvGet, kvIncr, kvExpire, kvDel } from './store.js';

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
    return Number(await kvGet(key)) || 0;
  } catch {
    return 0;
  }
}

/** Увеличивает счётчик и выставляет TTL окна при первом инкременте. */
export async function hitRateLimit(key, windowSec) {
  try {
    const n = await kvIncr(key);
    if (n === 1) await kvExpire(key, windowSec);
    return n;
  } catch {
    return 0;
  }
}

export async function clearRateLimit(key) {
  try {
    await kvDel(key);
  } catch {
    /* ignore */
  }
}
