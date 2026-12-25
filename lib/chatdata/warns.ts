import { getJSON, setJSON, kvDel } from '../store.ts';

const DAY = 86400000;

export async function getWarns(chatId: any, userId: any, expireDays = 14): Promise<AsbWarn[]> {
  const key = `warns:${chatId}:${userId}`;
  const list = await getJSON(key, []);
  if (!Array.isArray(list)) return [];
  const cutoff = Date.now() - Math.max(1, expireDays) * DAY;
  return list.filter((w): w is AsbWarn => Boolean(w) && Number((w as AsbWarn).at) >= cutoff);
}

export async function saveWarns(
  chatId: any,
  userId: any,
  list: AsbWarn[] | null | undefined,
  expireDays = 14
): Promise<void> {
  const key = `warns:${chatId}:${userId}`;
  if (!list || !list.length) {
    await kvDel(key);
    return;
  }
  const ttl = Math.max(1, expireDays) * 86400 + 86400;
  await setJSON(key, list, ttl);
}

export async function clearWarns(chatId: any, userId: any): Promise<void> {
  await kvDel(`warns:${chatId}:${userId}`);
}
export { DAY };
