import type { AsbAdDeletionEntry } from '@/types/domain.ts';
import { createDeletionQueue, BOT_DELETIONS_KEY, BOT_DELETIONS_LOCK_KEY } from '../deletion-queue.ts';
import { adsDeletionQueue } from '../ads/deletions.ts';

const botDeletionQueue = createDeletionQueue({
  key: BOT_DELETIONS_KEY,
  lockKey: BOT_DELETIONS_LOCK_KEY,
});

/** Атомарно преобразует очередь автоудалений рекламы (null — удалить запись). */
export async function updateAdDeletions(
  transform: (entry: AsbAdDeletionEntry) => AsbAdDeletionEntry | null
): Promise<void> {
  await adsDeletionQueue.update(transform);
}

/** Атомарно преобразует очередь чистки сообщений бота (null — удалить запись). */
export async function updateBotDeletions(
  transform: (entry: AsbAdDeletionEntry) => AsbAdDeletionEntry | null
): Promise<void> {
  await botDeletionQueue.update(transform);
}
