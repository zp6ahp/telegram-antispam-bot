import { setMembers } from '../store.js';
import { saveAds } from './repository.js';
import { ADS_CHATS_KEY } from './keys.js';
import { acquireAdsLock, releaseAdsLock, refreshAdsLock } from './lock.js';
import { processDeletions } from './deletions.js';
import { processChatAds } from './process-chat.js';

export { RETRY_BASE_MS, MAX_RETRY_DELAY_MS, MAX_AD_RETRIES } from './result.js';

/**
 * Обрабатывает все посты, у которых наступило время отправки, и очередь автоудалений.
 * Защищено блокировкой в Redis от одновременного запуска (cron + ручной вызов).
 * Обработка каждого чата изолирована: ошибка одного чата не останавливает остальные.
 */
/**
 * @param {AsbTelegramApi} api
 * @param {{ now?: number, saveAdsFn?: (chatId: any, ads: AsbAd[]) => Promise<any> }} [options]
 * @returns {Promise<AsbDueAdsResult>}
 */
export async function processDueAds(api, { now = Date.now(), saveAdsFn = saveAds } = {}) {
  const token = await acquireAdsLock(0);
  if (!token) {
    return { ok: true, locked: true, sent: 0, failed: 0, skipped: 0, recovered: 0, deleted: 0, chats: 0 };
  }

  try {
    const chatIds = /** @type {string[]} */ (await setMembers(ADS_CHATS_KEY));
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let recovered = 0;
    for (const chatIdStr of chatIds) {
      try {
        const res = await processChatAds({
          api,
          chatIdStr,
          now,
          saveAdsFn,
          refreshLock: () => refreshAdsLock(token),
        });
        sent += res.sent;
        failed += res.failed;
        skipped += res.skipped;
        recovered += res.recovered;
      } catch (/** @type {any} */ error) {
        if (error?.partial) {
          sent += error.partial.sent || 0;
          failed += error.partial.failed || 0;
          skipped += error.partial.skipped || 0;
          recovered += error.partial.recovered || 0;
        }
        console.error('[ads] chat processing failed:', chatIdStr, error?.message || error);
      }
    }
    const deleted = await processDeletions(api, now);
    return { ok: true, sent, failed, skipped, recovered, deleted, chats: chatIds.length };
  } finally {
    await releaseAdsLock(token);
  }
}
