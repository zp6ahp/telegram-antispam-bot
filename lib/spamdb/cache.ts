import { getJSON, setJSON } from '../store.ts';
import type { SpamDbResult } from './check.ts';

export const FAIL_CACHE_MS = 60 * 1000;

export interface SpamDbCacheRecord extends SpamDbResult {
  exp: number;
}

export function spamDbCacheKey(userId: number, providers: string[]): string {
  return `spamdb:${userId}:${providers.join('+')}`;
}

export async function readSpamDbCache(key: string): Promise<SpamDbCacheRecord | null> {
  try {
    const cached = await getJSON<SpamDbCacheRecord>(key, null);
    if (cached && cached.exp > Date.now()) return cached;
  } catch {
    /* кэш недоступен — просто идём в API */
  }
  return null;
}

export async function writeSpamDbCache(key: string, record: SpamDbCacheRecord, ttlSec: number): Promise<void> {
  try {
    await setJSON(key, record, ttlSec);
  } catch {
    /* ignore */
  }
}
