import { getJSON, setJSON, kvDel } from '../store.js';

const DAY = 86400000;

export async function getWarns(chatId, userId, expireDays = 14) {
  const key = `warns:${chatId}:${userId}`;
  const list = await getJSON(key, []);
  if (!Array.isArray(list)) return [];
  const cutoff = Date.now() - Math.max(1, expireDays) * DAY;
  return list.filter((w) => w && Number(w.at) >= cutoff);
}

export async function saveWarns(chatId, userId, list, expireDays = 14) {
  const key = `warns:${chatId}:${userId}`;
  if (!list || !list.length) {
    await kvDel(key);
    return;
  }
  const ttl = Math.max(1, expireDays) * 86400 + 86400;
  await setJSON(key, list, ttl);
}

export async function clearWarns(chatId, userId) {
  await kvDel(`warns:${chatId}:${userId}`);
}
export { DAY };
