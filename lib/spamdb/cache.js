import { getJSON, setJSON } from '../store.js';

export const FAIL_CACHE_MS = 60 * 1000;

export function spamDbCacheKey(userId, providers) {
  return `spamdb:${userId}:${providers.join('+')}`;
}

export async function readSpamDbCache(key) {
  try {
    const cached = await getJSON(key, null);
    if (cached && cached.exp > Date.now()) return cached;
  } catch {
    /* кэш недоступен — просто идём в API */
  }
  return null;
}

export async function writeSpamDbCache(key, record, ttlSec) {
  try {
    await setJSON(key, record, ttlSec);
  } catch {
    /* ignore */
  }
}
