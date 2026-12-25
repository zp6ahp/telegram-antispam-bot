import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { tg } from '../telegram.ts';
import { AD_DELETIONS_KEY } from './keys.ts';

export async function queueDeletion(chatId: any, messageId: number, deleteAt: number): Promise<void> {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON(AD_DELETIONS_KEY, []);
    const arr: any[] = Array.isArray(raw) ? raw : [];
    arr.push({ chatId: Number(chatId), messageId, deleteAt });
    await setJSON(AD_DELETIONS_KEY, arr.slice(-1000));
  });
}

async function claimDueDeletions(now: number): Promise<AsbAdDeletionEntry[]> {
  return withLock('lock:ads:deletions', async () => {
    const raw = (await getJSON(AD_DELETIONS_KEY, [])) as any[];
    if (!Array.isArray(raw) || !raw.length) return [];
    const due = raw.filter((e): e is AsbAdDeletionEntry => Boolean(e) && e.deleteAt <= now);
    if (!due.length) return [];
    const rest = raw.filter((e) => e && e.deleteAt > now);
    if (rest.length) await setJSON(AD_DELETIONS_KEY, rest);
    else await kvDel(AD_DELETIONS_KEY);
    return due;
  });
}

export async function processDeletions(api: AsbTelegramApi, now: number): Promise<number> {
  const due = await claimDueDeletions(now);
  let deleted = 0;
  for (const entry of due) {
    const res = await tg(() => api.deleteMessage(entry.chatId, entry.messageId));
    if (res.ok) deleted++;
  }
  return deleted;
}
