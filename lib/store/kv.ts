import { useRedis, warnMemory, mem, memLive, memSet } from './memory.ts';
import { redisCommand } from './redis.ts';

export async function kvGet(key: string): Promise<string | null> {
  if (useRedis()) return (await redisCommand<string | null>(['GET', key])) ?? null;
  warnMemory();
  const e = memLive(key);
  return e ? e.value : null;
}

export async function kvSet(key: string, value: unknown, ttlSec?: number): Promise<unknown> {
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
export async function kvSetNX(key: string, value: unknown, ttlSec?: number): Promise<boolean> {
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

export async function kvDel(...keys: string[]): Promise<unknown> {
  if (!keys.length) return 0;
  if (useRedis()) return redisCommand(['DEL', ...keys]);
  warnMemory();
  let n = 0;
  for (const k of keys) if (mem.kv.delete(k)) n++;
  return n;
}

export async function kvIncr(key: string): Promise<number> {
  if (useRedis()) return Number(await redisCommand(['INCR', key]));
  warnMemory();
  const e = memLive(key);
  const next = (e ? Number(e.value) || 0 : 0) + 1;
  mem.kv.set(key, { value: String(next), exp: e ? e.exp : 0 });
  return next;
}

export async function kvExpire(key: string, ttlSec: number): Promise<unknown> {
  if (useRedis()) return redisCommand(['EXPIRE', key, String(Math.floor(ttlSec))]);
  warnMemory();
  const e = memLive(key);
  if (e) e.exp = Date.now() + ttlSec * 1000;
  return e ? 1 : 0;
}
