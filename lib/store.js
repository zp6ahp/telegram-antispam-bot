import { getStorageConfig } from './config.js';

/**
 * Простое хранилище "ключ -> значение" поверх Upstash Redis REST API
 * (работает также с переменными Vercel KV).
 *
 * Если Redis не настроен (локальная разработка), используется in-memory
 * хранилище в globalThis — данные живут до перезапуска процесса.
 * На Vercel обязательно настройте Upstash Redis / Vercel KV.
 */

const mem =
  globalThis.__asbMemory ||
  (globalThis.__asbMemory = {
    kv: new Map(),
    sets: new Map(),
  });

let warnedMemory = false;
function warnMemory() {
  if (!warnedMemory && process.env.NODE_ENV === 'production') {
    warnedMemory = true;
    console.warn(
      '[store] Redis не настроен (UPSTASH_REDIS_REST_URL / KV_REST_API_URL). Используется память процесса — настройки и статистика не будут сохраняться на Vercel!'
    );
  }
}

function useRedis() {
  const c = getStorageConfig();
  return c.configured;
}

async function redisPipeline(commands) {
  const c = getStorageConfig();
  const res = await fetch(`${c.redisUrl.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${c.redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Redis HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Redis: неожиданный ответ');
  return data.map((item, i) => {
    if (item && item.error) {
      throw new Error(`Redis ${commands[i][0]} error: ${item.error}`);
    }
    return item ? item.result : null;
  });
}

async function redisCommand(command) {
  const [result] = await redisPipeline([command]);
  return result;
}

// ---------- memory helpers ----------

function memLive(key) {
  const e = mem.kv.get(key);
  if (!e) return null;
  if (e.exp && e.exp <= Date.now()) {
    mem.kv.delete(key);
    return null;
  }
  return e;
}

function memSet(key, value, ttlSec) {
  mem.kv.set(key, {
    value: String(value),
    exp: ttlSec ? Date.now() + ttlSec * 1000 : 0,
  });
}

// ---------- primitives ----------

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

/** Короткая распределённая блокировка для read-modify-write операций (SET NX + TTL). */
export async function withLock(key, fn, { ttlSec = 10, waitMs = 1500 } = {}) {
  const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + waitMs;
  let acquired = false;
  for (;;) {
    try {
      acquired = await kvSetNX(key, token, ttlSec);
    } catch {
      // Хранилище недоступно — не ждём впустую, fn сам вернёт/пробросит ошибку.
      break;
    }
    if (acquired || Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 30 + Math.floor(Math.random() * 40)));
  }
  try {
    return await fn();
  } finally {
    if (acquired) {
      try {
        await kvDel(key);
      } catch {
        /* ignore */
      }
    }
  }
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

// ---------- JSON helpers ----------

export async function getJSON(key, fallback = null) {
  const raw = await kvGet(key);
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function setJSON(key, value, ttlSec) {
  return kvSet(key, JSON.stringify(value), ttlSec);
}
