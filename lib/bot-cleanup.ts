import type { AsbChatId, AsbSettings } from '@/types/domain.ts';
import { createDeletionQueue, BOT_DELETIONS_KEY, BOT_DELETIONS_LOCK_KEY } from './deletion-queue.ts';
import { getSettings } from './settings-store.ts';
import { errorMessage } from './errors.ts';
import { logger } from './logger.ts';

export type BotCleanupSource = 'join' | 'general';

const botDeletionQueue = createDeletionQueue({
  key: BOT_DELETIONS_KEY,
  lockKey: BOT_DELETIONS_LOCK_KEY,
});

export const processBotMessageDeletions = botDeletionQueue.process;
export { BOT_DELETIONS_KEY };

/** Задержка автоудаления сообщения бота в мс (0 — чистка выключена/не применима). */
export function botCleanupDelayMs(
  settings: AsbSettings | null | undefined,
  source: BotCleanupSource
): number {
  const cfg = settings?.botCleanup;
  if (!cfg?.enabled) return 0;
  if (source !== 'join' && cfg.scope !== 'all') return 0;
  const minutes = Number(cfg.minutes) || 0;
  return minutes > 0 ? minutes * 60000 : 0;
}

/**
 * Планирует удаление сообщения бота в групповом чате по настройке botCleanup.
 * Личные чаты не затрагиваются; сообщения капчи и рекламы чистятся своими механизмами.
 */
export async function scheduleBotMessageCleanup({
  chatId,
  messageId,
  settings = null,
  source = 'general',
  now = Date.now(),
}: {
  chatId: AsbChatId;
  messageId: number | string | null | undefined;
  settings?: AsbSettings | null;
  source?: BotCleanupSource;
  now?: number;
}): Promise<boolean> {
  const msgId = Number(messageId);
  if (!Number.isFinite(msgId) || msgId <= 0) return false;
  const numericChat = Number(chatId);
  if (!Number.isFinite(numericChat) || numericChat > 0) return false;
  let resolved = settings;
  if (!resolved) {
    try {
      resolved = await getSettings(chatId);
    } catch {
      return false;
    }
  }
  const delayMs = botCleanupDelayMs(resolved, source);
  if (!delayMs) return false;
  try {
    await botDeletionQueue.enqueue(chatId, msgId, now + delayMs);
    return true;
  } catch (error) {
    logger.warn('[cleanup] schedule failed:', chatId, msgId, errorMessage(error));
    return false;
  }
}
