import { getJSON, setJSON } from '../store.ts';

export const FAIL_CACHE_MS = 60 * 1000;

/** @param {any} userId @param {string[]} providers @returns {string} */
export function spamDbCacheKey(userId: any, providers: string[]): string {
  return `spamdb:${userId}:${providers.join('+')}`;
}

/** @param {string} key @returns {Promise<any>} */
export async function readSpamDbCache(key: string): Promise<any> {
  try {
    const cached = await getJSON(key, null);
    if (cached && cached.exp > Date.now()) return cached;
  } catch {
    /* кэш недоступен — просто идём в API */
  }
  return null;
}

/** @param {string} key @param {Record<string, any>} record @param {number} ttlSec @returns {Promise<void>} */
export async function writeSpamDbCache(key: string, record: Record<string, any>, ttlSec: number): Promise<void> {
  try {
    await setJSON(key, record, ttlSec);
  } catch {
    /* ignore */
  }
}
