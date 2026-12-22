import { getJSON, setJSON, withLock } from '../store.js';

export async function getLogs(chatId) {
  const logs = await getJSON(`chat:logs:${chatId}`, []);
  return Array.isArray(logs) ? logs : [];
}

export async function addLog(chatId, entry) {
  return withLock(`lock:logs:${String(chatId)}`, async () => {
    const logs = await getLogs(chatId);
    const item = { t: Date.now(), ...entry };
    logs.unshift(item);
    const trimmed = logs.slice(0, 100);
    await setJSON(`chat:logs:${chatId}`, trimmed);
    return item;
  });
}
