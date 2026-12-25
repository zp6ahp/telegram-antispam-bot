// @ts-check
import { getJSON, setJSON, withLock, isLockTimeout } from '../store.js';
import { sanitizeStats, pruneDaily, DEFAULT_STATS } from '../stats.js';

/** @param {any} chatId @returns {Promise<any>} */
export async function getStats(chatId) {
  return sanitizeStats((await getJSON(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
}

/**
 * Инкрементирует счётчики статистики чата (включая дневные).
 * Поддерживаемые поля: messages, spam, warns, punishments, captchaPass, captchaFail.
 * @param {any} chatId
 * @param {Record<string, any>} [fields]
 * @returns {Promise<any>}
 */
export async function bumpStats(chatId, fields = {}) {
  try {
    return await withLock(`lock:stats:${String(chatId)}`, async () => {
      /** @type {Record<string, any>} */
      const stats = sanitizeStats((await getJSON(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
      const today = new Date().toISOString().slice(0, 10);
      if (!stats.daily[today]) stats.daily[today] = { messages: 0, spam: 0, warns: 0, punishments: 0 };
      /** @type {Record<string, any>} */
      const day = stats.daily[today];
      for (const [key, delta] of Object.entries(fields)) {
        const d = Number(delta) || 0;
        if (!d) continue;
        if (key === 'messages' || key === 'spam' || key === 'warns' || key === 'punishments') {
          stats[key] = Math.max(0, stats[key] + d);
          day[key] = Math.max(0, day[key] + d);
        } else if (key in stats) {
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
