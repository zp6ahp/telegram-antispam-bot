import { getStorageConfig } from '../config.ts';
import { logger } from '../logger.ts';

export interface MemEntry {
  value: string;
  exp: number;
}

export interface MemoryStore {
  kv: Map<string, MemEntry>;
  sets: Map<string, Set<string>>;
}

const mem: MemoryStore = globalThis.__asbMemory ?? { kv: new Map(), sets: new Map() };
if (!globalThis.__asbMemory) globalThis.__asbMemory = mem;

let warnedMemory = false;
export function warnMemory(): void {
  if (!warnedMemory && process.env.NODE_ENV === 'production') {
    warnedMemory = true;
    logger.warn(
      '[store] Redis не настроен (UPSTASH_REDIS_REST_URL / KV_REST_API_URL). Используется память процесса — настройки и статистика не будут сохраняться на Vercel!'
    );
  }
}

export function useRedis(): boolean {
  const c = getStorageConfig();
  return c.configured;
}

export function memLive(key: string): MemEntry | null {
  const e = mem.kv.get(key);
  if (!e) return null;
  if (e.exp && e.exp <= Date.now()) {
    mem.kv.delete(key);
    return null;
  }
  return e;
}

export function memSet(key: string, value: unknown, ttlSec?: number): void {
  mem.kv.set(key, {
    value: String(value),
    exp: ttlSec ? Date.now() + ttlSec * 1000 : 0,
  });
}

export { mem };
