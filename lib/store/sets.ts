import { useRedis, warnMemory, mem } from './memory.ts';
import { redisCommand } from './redis.ts';

export async function setAdd(key: string, member: string | number): Promise<unknown> {
  if (useRedis()) return redisCommand(['SADD', key, String(member)]);
  warnMemory();
  if (!mem.sets.has(key)) mem.sets.set(key, new Set());
  mem.sets.get(key)!.add(String(member));
  return 1;
}

export async function setRemove(key: string, member: string | number): Promise<unknown> {
  if (useRedis()) return redisCommand(['SREM', key, String(member)]);
  warnMemory();
  const s = mem.sets.get(key);
  if (!s) return 0;
  const had = s.delete(String(member));
  if (!s.size) mem.sets.delete(key);
  return had ? 1 : 0;
}

export async function setMembers(key: string): Promise<string[]> {
  if (useRedis()) return (await redisCommand<string[] | null>(['SMEMBERS', key])) || [];
  warnMemory();
  return Array.from(mem.sets.get(key) || []);
}
