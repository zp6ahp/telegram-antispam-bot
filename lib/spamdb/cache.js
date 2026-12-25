import { getJSON, setJSON } from '../store.js';

export const FAIL_CACHE_MS = 60 * 1000;

export function spamDbCacheKey(/** @type {any} */ userId, /** @type {any} */ providers) {
  return `spamdb:${userId}:${providers.join('+')}`;
}

export async function readSpamDbCache(/** @type {any} */ key) {
  try {
    const cached = await getJSON(key, null);
    if (cached && cached.exp > Date.now()) return cached;
  } catch {
    /* кэш недоступен — просто идём в API */
  }
  return null;
}

export async function writeSpamDbCache(/** @type {any} */ key, /** @type {any} */ record, /** @type {any} */ ttlSec) {
  try {
    await setJSON(key, record, ttlSec);
  } catch {
    /* ignore */
  }
}
