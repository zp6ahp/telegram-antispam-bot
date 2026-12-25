import { useRedis, warnMemory, mem } from './memory.ts';
import { redisCommand } from './redis.ts';

export async function setAdd(key: any, member: any): Promise<any> {
  if (useRedis()) return redisCommand(['SADD', key, String(member)]);
  warnMemory();
  if (!mem.sets.has(key)) mem.sets.set(key, new Set());
  mem.sets.get(key)!.add(String(member));
  return 1;
}

export async function setRemove(key: any, member: any): Promise<any> {
  if (useRedis()) return redisCommand(['SREM', key, String(member)]);
  warnMemory();
  const s = mem.sets.get(key);
  if (!s) return 0;
  const had = s.delete(String(member));
  if (!s.size) mem.sets.delete(key);
  return had ? 1 : 0;
}

export async function setMembers(key: any): Promise<string[]> {
  if (useRedis()) return (await redisCommand(['SMEMBERS', key])) || [];
  warnMemory();
  return Array.from(mem.sets.get(key) || []);
}
