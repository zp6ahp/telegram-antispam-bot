import type { AsbChatId, AsbTelegramApi } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock } from './store.ts';
import { tg } from './telegram.ts';

export const AD_DELETIONS_LOCK_KEY = 'lock:ads:deletions';
export const BOT_DELETIONS_KEY = 'bot:deletions';
export const BOT_DELETIONS_LOCK_KEY = 'lock:bot:deletions';

export interface DeletionQueueEntry {
  chatId: number;
  messageId: number;
  deleteAt: number;
}

export interface DeletionQueueOptions {
  key: string;
  lockKey: string;
  limit?: number;
}

export interface QueueTimingOptions {
  waitMs?: number;
}

export interface DeletionQueue {
  enqueue(
    chatId: AsbChatId,
    messageId: number,
    deleteAt: number,
    options?: QueueTimingOptions
  ): Promise<void>;
  process(api: AsbTelegramApi, now: number, options?: QueueTimingOptions): Promise<number>;
  update(
    transform: (entry: DeletionQueueEntry) => DeletionQueueEntry | null,
    options?: QueueTimingOptions
  ): Promise<void>;
  removeChat(chatId: AsbChatId, options?: QueueTimingOptions): Promise<void>;
  moveChat(oldId: AsbChatId, newId: AsbChatId, options?: QueueTimingOptions): Promise<void>;
}

function isEntry(value: unknown): value is DeletionQueueEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<DeletionQueueEntry>;
  return (
    typeof entry.chatId === 'number' &&
    typeof entry.messageId === 'number' &&
    typeof entry.deleteAt === 'number'
  );
}

/** Фабрика независимых очередей отложенного удаления сообщений (реклама, чистка бота и т.п.). */
export function createDeletionQueue({
  key,
  lockKey,
  limit = 5000,
}: DeletionQueueOptions): DeletionQueue {
  async function update(
    transform: (entry: DeletionQueueEntry) => DeletionQueueEntry | null,
    { waitMs = 2500 }: QueueTimingOptions = {}
  ): Promise<void> {
    await withLock(
      lockKey,
      async () => {
        const raw = await getJSON<unknown>(key, []);
        if (!Array.isArray(raw) || !raw.length) return;
        let changed = false;
        const next: DeletionQueueEntry[] = [];
        for (const item of raw) {
          if (!isEntry(item)) continue;
          const mapped = transform(item);
          if (mapped !== item) changed = true;
          if (mapped) next.push(mapped);
        }
        if (!changed) return;
        if (next.length) await setJSON(key, next);
        else await kvDel(key);
      },
      { waitMs }
    );
  }

  async function enqueue(
    chatId: AsbChatId,
    messageId: number,
    deleteAt: number,
    { waitMs = 2500 }: QueueTimingOptions = {}
  ): Promise<void> {
    await withLock(
      lockKey,
      async () => {
        const raw = await getJSON<DeletionQueueEntry[]>(key, []);
        const entries: DeletionQueueEntry[] = Array.isArray(raw) ? raw : [];
        entries.push({ chatId: Number(chatId), messageId, deleteAt });
        await setJSON(key, entries.slice(-limit));
      },
      { waitMs }
    );
  }

  async function claimDue(now: number, waitMs: number): Promise<DeletionQueueEntry[]> {
    return withLock(
      lockKey,
      async () => {
        const raw = await getJSON<unknown>(key, []);
        if (!Array.isArray(raw) || !raw.length) return [];
        const entries = raw.filter(isEntry);
        const due = entries.filter((entry) => entry.deleteAt <= now);
        if (!due.length) return [];
        const rest = entries.filter((entry) => entry.deleteAt > now);
        if (rest.length) await setJSON(key, rest);
        else await kvDel(key);
        return due;
      },
      { waitMs }
    );
  }

  async function process(
    api: AsbTelegramApi,
    now: number,
    { waitMs = 2500 }: QueueTimingOptions = {}
  ): Promise<number> {
    const due = await claimDue(now, waitMs);
    let deleted = 0;
    for (const entry of due) {
      const res = await tg(() => api.deleteMessage(entry.chatId, entry.messageId));
      if (res.ok) deleted++;
    }
    return deleted;
  }

  async function removeChat(chatId: AsbChatId, options?: QueueTimingOptions): Promise<void> {
    const id = String(chatId);
    await update((entry) => (String(entry.chatId) === id ? null : entry), options);
  }

  async function moveChat(oldId: AsbChatId, newId: AsbChatId, options?: QueueTimingOptions): Promise<void> {
    const from = String(oldId);
    await update((entry) => (String(entry.chatId) === from ? { ...entry, chatId: Number(newId) } : entry), options);
  }

  return { enqueue, process, update, removeChat, moveChat };
}
