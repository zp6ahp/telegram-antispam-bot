import type { AsbAdDeletionEntry, AsbChatId, AsbTelegramApi } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { tg } from '../telegram.ts';
import { AD_DELETIONS_KEY } from './keys.ts';

export async function queueDeletion(chatId: AsbChatId, messageId: number, deleteAt: number): Promise<void> {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON<AsbAdDeletionEntry[]>(AD_DELETIONS_KEY, []);
    const arr: AsbAdDeletionEntry[] = Array.isArray(raw) ? raw : [];
    arr.push({ chatId: Number(chatId), messageId, deleteAt });
    await setJSON(AD_DELETIONS_KEY, arr.slice(-1000));
  });
}

async function claimDueDeletions(now: number): Promise<AsbAdDeletionEntry[]> {
  return withLock('lock:ads:deletions', async () => {
    const raw = await getJSON<unknown>(AD_DELETIONS_KEY, []);
    if (!Array.isArray(raw) || !raw.length) return [];
    const entries = raw.filter((e): e is AsbAdDeletionEntry => {
      if (!e || typeof e !== 'object') return false;
      const entry = e as Partial<AsbAdDeletionEntry>;
      return typeof entry.chatId === 'number' && typeof entry.messageId === 'number' && typeof entry.deleteAt === 'number';
    });
    const due = entries.filter((e) => e.deleteAt <= now);
    if (!due.length) return [];
    const rest = entries.filter((e) => e.deleteAt > now);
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
