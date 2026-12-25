import { useRedis } from './memory.ts';
import { redisPipeline } from './redis.ts';
import { kvGet, kvSet } from './primitives.ts';

export async function getJSON<T = unknown>(key: string, fallback: T | null = null): Promise<T | null> {
  const raw = await kvGet(key);
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Батч-чтение JSON-значений. В Redis выполняется одним HTTP pipeline (GET × N),
 * в memory-режиме — обычными параллельными чтениями.
 */
export async function getJSONMany(keys: string[]): Promise<unknown[]> {
  if (!keys.length) return [];
  if (!useRedis()) return Promise.all(keys.map((key) => getJSON(key, null)));
  const raws = await redisPipeline(keys.map((key) => ['GET', key]));
  return raws.map((raw) => {
    if (typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  });
}

export async function setJSON(key: string, value: unknown, ttlSec?: number): Promise<unknown> {
  return kvSet(key, JSON.stringify(value), ttlSec);
}
