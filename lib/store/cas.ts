import { useRedis, warnMemory, mem, memLive } from './memory.ts';
import { redisCommand } from './redis.ts';

let warnedEvalFallback = false;
function warnEvalFallback(): void {
  if (warnedEvalFallback) return;
  warnedEvalFallback = true;
  console.warn('[store] Redis EVAL недоступен — используется неатомарный fallback для CAS (ALLOW_REDIS_CAS_FALLBACK=1)');
}

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (message) return String(message);
  }
  return String(error);
}

function luaError(error: unknown): Error & { code?: string } {
  const err = new Error(
    `Redis не поддерживает Lua EVAL; атомарные CAS-операции недоступны (${errorText(error)})`
  ) as Error & { code?: string };
  err.code = 'REDIS_LUA_UNSUPPORTED';
  return err;
}

/** Атомарно удаляет ключ, только если его значение совпадает с expected. */
export async function kvCompareAndDel(key: string, expected: unknown): Promise<number> {
  const exp = String(expected ?? '');
  if (useRedis()) {
    const script =
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
    try {
      return Number(await redisCommand(['EVAL', script, '1', key, exp])) || 0;
    } catch (error) {
      if (process.env.ALLOW_REDIS_CAS_FALLBACK !== '1') throw luaError(error);
      warnEvalFallback();
      const current = await redisCommand(['GET', key]);
      if (current === null || String(current) !== exp) return 0;
      return Number(await redisCommand(['DEL', key])) || 0;
    }
  }
  warnMemory();
  const e = memLive(key);
  if (!e || e.value !== exp) return 0;
  mem.kv.delete(key);
  return 1;
}

/** Атомарно продлевает TTL ключа, только если его значение совпадает с expected. */
export async function kvCompareAndExpire(key: string, expected: unknown, ttlSec: number): Promise<number> {
  const exp = String(expected ?? '');
  const ttl = String(Math.floor(ttlSec));
  if (useRedis()) {
    const script =
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('EXPIRE', KEYS[1], ARGV[2]) else return 0 end";
    try {
      return Number(await redisCommand(['EVAL', script, '1', key, exp, ttl])) || 0;
    } catch (error) {
      if (process.env.ALLOW_REDIS_CAS_FALLBACK !== '1') throw luaError(error);
      warnEvalFallback();
      const current = await redisCommand(['GET', key]);
      if (current === null || String(current) !== exp) return 0;
      return Number(await redisCommand(['EXPIRE', key, ttl])) || 0;
    }
  }
  warnMemory();
  const e = memLive(key);
  if (!e || e.value !== exp) return 0;
  e.exp = Date.now() + ttlSec * 1000;
  return 1;
}
