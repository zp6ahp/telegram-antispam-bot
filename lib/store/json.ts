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

export async function setJSON(key: string, value: unknown, ttlSec?: number): Promise<unknown> {
  return kvSet(key, JSON.stringify(value), ttlSec);
}
