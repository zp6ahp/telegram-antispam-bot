import { getJSON, setJSON, withLock, isLockTimeout } from '../store.js';

export async function getLogs(chatId: any): Promise<AsbLogEntry[]> {
  const logs = await getJSON(`chat:logs:${chatId}`, []);
  return Array.isArray(logs) ? logs : [];
}

export async function addLog(chatId: any, entry: AsbLogEntryInput): Promise<AsbLogEntry | null> {
  try {
    return await withLock(`lock:logs:${String(chatId)}`, async () => {
      const logs = await getLogs(chatId);
      const item: AsbLogEntry = { t: Date.now(), ...entry };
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
