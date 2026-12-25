import { useRedis, warnMemory, mem, memLive } from './memory.ts';
import { redisCommand } from './redis.ts';

/** Глоб-шаблон (`*`, `?`) → регулярное выражение для in-memory хранилища. */
function globToRegExp(pattern: string): RegExp {
  const escaped = String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

/** Возвращает ключи, подходящие под glob-шаблон (SCAN в Redis, перебор в памяти). */
export async function kvKeys(pattern: string): Promise<string[]> {
  if (useRedis()) {
    const keys: string[] = [];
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
  const keys: string[] = [];
  for (const key of Array.from(mem.kv.keys())) {
    if (!re.test(key)) continue;
    if (memLive(key)) keys.push(key);
  }
  return keys;
}

/** Переименовывает ключ, сохраняя TTL. Возвращает false, если исходного ключа нет. */
export async function kvRename(oldKey: string, newKey: string): Promise<boolean> {
  if (oldKey === newKey) return true;
  if (useRedis()) {
    try {
      await redisCommand(['RENAME', oldKey, newKey]);
      return true;
    } catch (error) {
      if (/no such key/i.test(String((error as { message?: string })?.message || error))) return false;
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
