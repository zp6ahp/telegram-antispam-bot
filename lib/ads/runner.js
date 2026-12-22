import { setMembers, setRemove } from '../store.js';
import { getAds, saveAds } from './repository.js';
import { computeNextRun } from './schedule.js';
import { ADS_CHATS_KEY } from './keys.js';
import { acquireAdsLock, releaseAdsLock, refreshAdsLock } from './lock.js';
import { sendAd } from './delivery.js';
import { processDeletions } from './deletions.js';

export const RETRY_BASE_MS = 5 * 60 * 1000;
export const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
export const MAX_AD_RETRIES = 5;

function retryDelay(attempt) {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1), MAX_RETRY_DELAY_MS);
}

/**
 * Обрабатывает все посты, у которых наступило время отправки, и очередь автоудалений.
 * Защищено блокировкой в Redis от одновременного запуска (cron + ручной вызов).
 * При ошибке отправки пост остаётся активным и повторяется через RETRY_DELAY_MS.
 */
export async function processDueAds(api, { now = Date.now() } = {}) {
  const token = await acquireAdsLock(0);
  if (!token) return { ok: true, locked: true, sent: 0, failed: 0, deleted: 0, chats: 0 };

  try {
    const chatIds = await setMembers(ADS_CHATS_KEY);
    let sent = 0;
    let failed = 0;
    for (const chatIdStr of chatIds) {
      try {
        const ads = await getAds(chatIdStr);
        if (!ads.length) {
          await setRemove(ADS_CHATS_KEY, chatIdStr);
          continue;
        }
        let changed = false;
        const chatId = Number(chatIdStr);
        for (const ad of ads) {
          if (!ad.enabled) continue;
          if (!ad.nextRunAt || ad.nextRunAt > now) continue;

          let result;
          try {
            result = await sendAd(api, chatId, ad);
          } catch (error) {
            result = { ok: false, error: String(error?.message || error) };
          }
          const finishedAt = Date.now();
          ad.lastRunAt = finishedAt;
          ad.updatedAt = finishedAt;
          if (result.ok) {
            sent++;
            ad.sentCount = (Number(ad.sentCount) || 0) + 1;
            ad.lastError = '';
            ad.retryCount = 0;
            if (ad.schedule?.type === 'once') {
              ad.enabled = false;
              ad.nextRunAt = 0;
            } else {
              ad.nextRunAt = computeNextRun(ad.schedule, finishedAt);
            }
          } else {
            failed++;
            ad.lastError = result.error || 'Ошибка отправки';
            ad.retryCount = (Number(ad.retryCount) || 0) + 1;
            if (ad.retryCount >= MAX_AD_RETRIES) {
              ad.enabled = false;
              ad.nextRunAt = 0;
            } else {
              ad.nextRunAt = finishedAt + retryDelay(ad.retryCount);
            }
          }
          changed = true;
          await refreshAdsLock(token);
        }
        if (changed) await saveAds(chatIdStr, ads);
      } catch (error) {
        console.error('[ads] chat processing failed:', chatIdStr, error?.message || error);
      }
    }
    const deleted = await processDeletions(api, now);
    return { ok: true, sent, failed, deleted, chats: chatIds.length };
  } finally {
    await releaseAdsLock(token);
  }
}
