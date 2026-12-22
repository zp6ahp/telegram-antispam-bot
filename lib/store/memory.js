import { getStorageConfig } from '../config.js';

const mem =
  globalThis.__asbMemory ||
  (globalThis.__asbMemory = {
    kv: new Map(),
    sets: new Map(),
  });

let warnedMemory = false;
export function warnMemory() {
  if (!warnedMemory && process.env.NODE_ENV === 'production') {
    warnedMemory = true;
    console.warn(
      '[store] Redis не настроен (UPSTASH_REDIS_REST_URL / KV_REST_API_URL). Используется память процесса — настройки и статистика не будут сохраняться на Vercel!'
    );
  }
}

export function useRedis() {
  const c = getStorageConfig();
  return c.configured;
}

export function memLive(key) {
  const e = mem.kv.get(key);
  if (!e) return null;
  if (e.exp && e.exp <= Date.now()) {
    mem.kv.delete(key);
    return null;
  }
  return e;
}

export function memSet(key, value, ttlSec) {
  mem.kv.set(key, {
    value: String(value),
    exp: ttlSec ? Date.now() + ttlSec * 1000 : 0,
  });
}

export { mem };
