import type { AsbAdDeletionEntry, AsbChatId, AsbTelegramApi } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock } from './store.ts';
import { tg } from './telegram.ts';
import { AD_DELETIONS_KEY } from './ads/keys.ts';

const QUEUE_LIMIT = 5000;

/** Ставит сообщение в очередь на отложенное удаление (реклама и чистка сообщений бота). */
export async function queueDeletion(
  chatId: AsbChatId,
  messageId: number,
  deleteAt: number,
  { waitMs = 2500 }: { waitMs?: number } = {}
): Promise<void> {
  await withLock(
    'lock:ads:deletions',
    async () => {
      const raw = await getJSON<AsbAdDeletionEntry[]>(AD_DELETIONS_KEY, []);
      const arr: AsbAdDeletionEntry[] = Array.isArray(raw) ? raw : [];
      arr.push({ chatId: Number(chatId), messageId, deleteAt });
      await setJSON(AD_DELETIONS_KEY, arr.slice(-QUEUE_LIMIT));
    },
    { waitMs }
  );
}

async function claimDueDeletions(now: number, waitMs: number): Promise<AsbAdDeletionEntry[]> {
  return withLock(
    'lock:ads:deletions',
    async () => {
      const raw = await getJSON<unknown>(AD_DELETIONS_KEY, []);
      if (!Array.isArray(raw) || !raw.length) return [];
      const entries = raw.filter((e): e is AsbAdDeletionEntry => {
        if (!e || typeof e !== 'object') return false;
        const entry = e as Partial<AsbAdDeletionEntry>;
        return (
          typeof entry.chatId === 'number' &&
          typeof entry.messageId === 'number' &&
          typeof entry.deleteAt === 'number'
        );
      });
      const due = entries.filter((e) => e.deleteAt <= now);
      if (!due.length) return [];
      const rest = entries.filter((e) => e.deleteAt > now);
      if (rest.length) await setJSON(AD_DELETIONS_KEY, rest);
      else await kvDel(AD_DELETIONS_KEY);
      return due;
    },
    { waitMs }
  );
}

/** Удаляет сообщения, у которых наступило время (ошибки удаления не прерывают очередь). */
export async function processDeletions(
  api: AsbTelegramApi,
  now: number,
  { waitMs = 2500 }: { waitMs?: number } = {}
): Promise<number> {
  const due = await claimDueDeletions(now, waitMs);
  let deleted = 0;
  for (const entry of due) {
    const res = await tg(() => api.deleteMessage(entry.chatId, entry.messageId));
    if (res.ok) deleted++;
  }
  return deleted;
}
