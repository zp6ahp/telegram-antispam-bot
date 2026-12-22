import { useRedis, warnMemory, mem, memLive, memSet } from './memory.js';
import { redisCommand } from './redis.js';

export async function kvGet(key) {
  if (useRedis()) return (await redisCommand(['GET', key])) ?? null;
  warnMemory();
  const e = memLive(key);
  return e ? e.value : null;
}

export async function kvSet(key, value, ttlSec) {
  if (useRedis()) {
    const cmd = ['SET', key, String(value)];
    if (ttlSec && ttlSec > 0) cmd.push('EX', String(Math.floor(ttlSec)));
    return redisCommand(cmd);
  }
  warnMemory();
  memSet(key, value, ttlSec);
  return 'OK';
}

/** Атомарно устанавливает ключ, только если его нет. Возвращает true, если ключ установлен. */
export async function kvSetNX(key, value, ttlSec) {
  if (useRedis()) {
    const cmd = ['SET', key, String(value), 'NX'];
    if (ttlSec && ttlSec > 0) cmd.push('EX', String(Math.floor(ttlSec)));
    const res = await redisCommand(cmd);
    return res === 'OK';
  }
  warnMemory();
  if (memLive(key)) return false;
  memSet(key, value, ttlSec);
  return true;
}

export async function kvDel(...keys) {
  if (!keys.length) return 0;
  if (useRedis()) return redisCommand(['DEL', ...keys]);
  warnMemory();
  let n = 0;
  for (const k of keys) if (mem.kv.delete(k)) n++;
  return n;
}

export async function kvIncr(key) {
  if (useRedis()) return Number(await redisCommand(['INCR', key]));
  warnMemory();
  const e = memLive(key);
  const next = (e ? Number(e.value) || 0 : 0) + 1;
  mem.kv.set(key, { value: String(next), exp: e ? e.exp : 0 });
  return next;
}

export async function kvExpire(key, ttlSec) {
  if (useRedis()) return redisCommand(['EXPIRE', key, String(Math.floor(ttlSec))]);
  warnMemory();
  const e = memLive(key);
  if (e) e.exp = Date.now() + ttlSec * 1000;
  return e ? 1 : 0;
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

/** Глоб-шаблон (`*`, `?`) → регулярное выражение для in-memory хранилища. */
function globToRegExp(pattern) {
  const escaped = String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

/** Возвращает ключи, подходящие под glob-шаблон (SCAN в Redis, перебор в памяти). */
export async function kvKeys(pattern) {
  if (useRedis()) {
    const keys = [];
    let cursor = '0';
    do {
      const res = await redisCommand(['SCAN', cursor, 'MATCH', pattern, 'COUNT', 200]);
      if (!Array.isArray(res) || res.length < 2) break;
      cursor = String(res[0] ?? '0');
      for (const key of Array.isArray(res[1]) ? res[1] : []) {
        if (typeof key === 'string') keys.push(key);
      }
    } while (cursor !== '0');
    return keys;
  }
  warnMemory();
  const re = globToRegExp(pattern);
  const keys = [];
  for (const key of Array.from(mem.kv.keys())) {
    if (!re.test(key)) continue;
    if (memLive(key)) keys.push(key);
  }
  return keys;
}

/** Переименовывает ключ, сохраняя TTL. Возвращает false, если исходного ключа нет. */
export async function kvRename(oldKey, newKey) {
  if (oldKey === newKey) return true;
  if (useRedis()) {
    try {
      await redisCommand(['RENAME', oldKey, newKey]);
      return true;
    } catch (error) {
      if (/no such key/i.test(String(error?.message || error))) return false;
      throw error;
    }
  }
  warnMemory();
  const e = memLive(oldKey);
  if (!e) return false;
  mem.kv.set(newKey, { value: e.value, exp: e.exp });
  mem.kv.delete(oldKey);
  return true;
}

export async function setAdd(key, member) {
  if (useRedis()) return redisCommand(['SADD', key, String(member)]);
  warnMemory();
  if (!mem.sets.has(key)) mem.sets.set(key, new Set());
  mem.sets.get(key).add(String(member));
  return 1;
}

export async function setRemove(key, member) {
  if (useRedis()) return redisCommand(['SREM', key, String(member)]);
  warnMemory();
  const s = mem.sets.get(key);
  if (!s) return 0;
  const had = s.delete(String(member));
  if (!s.size) mem.sets.delete(key);
  return had ? 1 : 0;
}

export async function setMembers(key) {
  if (useRedis()) return (await redisCommand(['SMEMBERS', key])) || [];
  warnMemory();
  return Array.from(mem.sets.get(key) || []);
}
