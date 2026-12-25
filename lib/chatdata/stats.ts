import type { AsbChatId, AsbChatStats, AsbStatField } from '@/types/domain.ts';
import { getJSON, setJSON, withLock, isLockTimeout } from '../store.ts';
import { sanitizeStats, pruneDaily, DEFAULT_STATS } from '../stats.ts';

export async function getStats(chatId: AsbChatId): Promise<AsbChatStats> {
  return sanitizeStats((await getJSON<AsbChatStats>(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
}

/**
 * Инкрементирует счётчики статистики чата (включая дневные).
 * Поддерживаемые поля: messages, spam, warns, punishments, captchaPass, captchaFail.
 */
export async function bumpStats(
  chatId: AsbChatId,
  fields: Partial<Record<AsbStatField, number>> = {}
): Promise<AsbChatStats> {
  try {
    return await withLock(`lock:stats:${String(chatId)}`, async () => {
      const stats = sanitizeStats((await getJSON<AsbChatStats>(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
      const today = new Date().toISOString().slice(0, 10);
      if (!stats.daily[today]) stats.daily[today] = { messages: 0, spam: 0, warns: 0, punishments: 0 };
      const day = stats.daily[today];
      for (const [key, delta] of Object.entries(fields)) {
        const d = Number(delta) || 0;
        if (!d) continue;
        if (key === 'messages' || key === 'spam' || key === 'warns' || key === 'punishments') {
          stats[key] = Math.max(0, stats[key] + d);
          day[key] = Math.max(0, day[key] + d);
        } else if (key === 'captchaPass' || key === 'captchaFail') {
          stats[key] = Math.max(0, stats[key] + d);
        }
      }
      stats.daily = pruneDaily(stats.daily, 14);
      await setJSON(`chat:stats:${chatId}`, stats);
      return stats;
    });
  } catch (error) {
    if (!isLockTimeout(error)) throw error;
    console.warn('[stats] lock timeout, update skipped:', chatId);
    return getStats(chatId);
  }
}
