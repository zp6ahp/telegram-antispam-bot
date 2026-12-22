import { useRedis, warnMemory, mem, memLive } from './memory.js';
import { redisCommand } from './redis.js';

let warnedEvalFallback = false;
function warnEvalFallback() {
  if (warnedEvalFallback) return;
  warnedEvalFallback = true;
  console.warn('[store] Redis EVAL недоступен — используется неатомарный fallback для CAS');
}

/** Атомарно удаляет ключ, только если его значение совпадает с expected. */
export async function kvCompareAndDel(key, expected) {
  const exp = String(expected ?? '');
  if (useRedis()) {
    const script =
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
    try {
      return Number(await redisCommand(['EVAL', script, '1', key, exp])) || 0;
    } catch {
      // Fallback для окружений без Lua: сравнение и удаление отдельными командами.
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
export async function kvCompareAndExpire(key, expected, ttlSec) {
  const exp = String(expected ?? '');
  const ttl = String(Math.floor(ttlSec));
  if (useRedis()) {
    const script =
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('EXPIRE', KEYS[1], ARGV[2]) else return 0 end";
    try {
      return Number(await redisCommand(['EVAL', script, '1', key, exp, ttl])) || 0;
    } catch {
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
