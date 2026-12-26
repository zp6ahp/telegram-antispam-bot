import { createDeletionQueue, AD_DELETIONS_LOCK_KEY } from '../deletion-queue.ts';
import { AD_DELETIONS_KEY } from './keys.ts';

/** Очередь автоудалений рекламных постов (отдельная от чистки сообщений бота). */
export const adsDeletionQueue = createDeletionQueue({
  key: AD_DELETIONS_KEY,
  lockKey: AD_DELETIONS_LOCK_KEY,
});

export const queueDeletion = adsDeletionQueue.enqueue;
export const processDeletions = adsDeletionQueue.process;
