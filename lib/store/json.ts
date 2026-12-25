import { kvGet, kvSet } from './primitives.ts';

export async function getJSON(key: string, fallback: any = null): Promise<any> {
  const raw = await kvGet(key);
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function setJSON(key: string, value: unknown, ttlSec?: number): Promise<any> {
  return kvSet(key, JSON.stringify(value), ttlSec);
}
