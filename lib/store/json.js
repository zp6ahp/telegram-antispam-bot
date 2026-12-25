import { kvGet, kvSet } from './primitives.js';

/**
 * @param {string} key
 * @param {any} [fallback]
 * @returns {Promise<any>}
 */
export async function getJSON(key, fallback = null) {
  const raw = await kvGet(key);
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * @param {string} key
 * @param {any} value
 * @param {number} [ttlSec]
 * @returns {Promise<any>}
 */
export async function setJSON(key, value, ttlSec) {
  return kvSet(key, JSON.stringify(value), ttlSec);
}
