// @ts-check
import { getJSON, setJSON, withLock, isLockTimeout } from '../store.js';

/** @param {any} chatId @returns {Promise<AsbLogEntry[]>} */
export async function getLogs(chatId) {
  const logs = await getJSON(`chat:logs:${chatId}`, []);
  return Array.isArray(logs) ? logs : [];
}

/** @param {any} chatId @param {AsbLogEntryInput} entry @returns {Promise<AsbLogEntry | null>} */
export async function addLog(chatId, entry) {
  try {
    return await withLock(`lock:logs:${String(chatId)}`, async () => {
      const logs = await getLogs(chatId);
      /** @type {AsbLogEntry} */
      const item = { t: Date.now(), ...entry };
      logs.unshift(item);
      const trimmed = logs.slice(0, 100);
      await setJSON(`chat:logs:${chatId}`, trimmed);
      return item;
    });
  } catch (error) {
    if (!isLockTimeout(error)) throw error;
    console.warn('[logs] lock timeout, entry skipped:', chatId);
    return null;
  }
}
