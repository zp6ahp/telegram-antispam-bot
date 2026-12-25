import { useRedis, warnMemory, mem, memLive, memSet } from './memory.js';
import { redisCommand } from './redis.js';

/** @param {string} key @returns {Promise<any>} */
export async function kvGet(key) {
  if (useRedis()) return (await redisCommand(['GET', key])) ?? null;
  warnMemory();
  const e = memLive(key);
  return e ? e.value : null;
}

/** @param {string} key @param {any} value @param {number} [ttlSec] @returns {Promise<any>} */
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
/** @param {string} key @param {any} value @param {number} [ttlSec] @returns {Promise<boolean>} */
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

/** @param {...string} keys @returns {Promise<number>} */
export async function kvDel(...keys) {
  if (!keys.length) return 0;
  if (useRedis()) return redisCommand(['DEL', ...keys]);
  warnMemory();
  let n = 0;
  for (const k of keys) if (mem.kv.delete(k)) n++;
  return n;
}

export async function kvIncr(/** @type {any} */ key) {
  if (useRedis()) return Number(await redisCommand(['INCR', key]));
  warnMemory();
  const e = memLive(key);
  const next = (e ? Number(e.value) || 0 : 0) + 1;
  mem.kv.set(key, { value: String(next), exp: e ? e.exp : 0 });
  return next;
}

export async function kvExpire(/** @type {any} */ key, /** @type {any} */ ttlSec) {
  if (useRedis()) return redisCommand(['EXPIRE', key, String(Math.floor(ttlSec))]);
  warnMemory();
  const e = memLive(key);
  if (e) e.exp = Date.now() + ttlSec * 1000;
  return e ? 1 : 0;
}
