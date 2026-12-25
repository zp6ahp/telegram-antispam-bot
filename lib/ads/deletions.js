import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { tg } from '../telegram.ts';
import { AD_DELETIONS_KEY } from './keys.js';

/** @param {any} chatId @param {number} messageId @param {number} deleteAt @returns {Promise<void>} */
export async function queueDeletion(chatId, messageId, deleteAt) {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON(AD_DELETIONS_KEY, []);
    const arr = Array.isArray(raw) ? raw : [];
    arr.push({ chatId: Number(chatId), messageId, deleteAt });
    await setJSON(AD_DELETIONS_KEY, arr.slice(-1000));
  });
}

/** @param {number} now @returns {Promise<AsbAdDeletionEntry[]>} */
async function claimDueDeletions(now) {
  return withLock('lock:ads:deletions', async () => {
    const raw = /** @type {any[]} */ (await getJSON(AD_DELETIONS_KEY, []));
    if (!Array.isArray(raw) || !raw.length) return [];
    const due = raw.filter((e) => e && e.deleteAt <= now);
    if (!due.length) return [];
    const rest = raw.filter((e) => e && e.deleteAt > now);
    if (rest.length) await setJSON(AD_DELETIONS_KEY, rest);
    else await kvDel(AD_DELETIONS_KEY);
    return due;
  });
}

/** @param {AsbTelegramApi} api @param {number} now @returns {Promise<number>} */
export async function processDeletions(api, now) {
  const due = await claimDueDeletions(now);
  let deleted = 0;
  for (const entry of due) {
    const res = await tg(() => api.deleteMessage(entry.chatId, entry.messageId));
    if (res.ok) deleted++;
  }
  return deleted;
}
