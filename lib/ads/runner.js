import { setMembers, setRemove } from '../store.js';
import { getAds, saveAds } from './repository.js';
import { computeNextRun } from './schedule.js';
import { ADS_CHATS_KEY } from './keys.js';
import { acquireAdsLock, releaseAdsLock, refreshAdsLock } from './lock.js';
import { sendAd } from './delivery.js';
import { processDeletions } from './deletions.js';
import { computeBackoffDelay } from '../backoff.js';

export const RETRY_BASE_MS = 5 * 60 * 1000;
export const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
export const MAX_AD_RETRIES = 5;

function advanceAfterInFlight(ad, startedAt) {
  ad.lastRunAt = startedAt;
  ad.updatedAt = Date.now();
  if (ad.schedule?.type === 'once') {
    ad.enabled = false;
    ad.nextRunAt = 0;
  } else {
    ad.nextRunAt = computeNextRun(ad.schedule, startedAt);
  }
  delete ad.inFlight;
}

/**
 * Обрабатывает все посты, у которых наступило время отправки, и очередь автоудалений.
 * Защищено блокировкой в Redis от одновременного запуска (cron + ручной вызов).
 * Перед отправкой сохраняется маркер inFlight: если сохранить результат после
 * отправки не удалось, следующий запуск не отправит дубль, а сдвинет расписание.
 */
export async function processDueAds(api, { now = Date.now(), saveAdsFn = saveAds } = {}) {
  const token = await acquireAdsLock(0);
  if (!token) return { ok: true, locked: true, sent: 0, failed: 0, skipped: 0, deleted: 0, chats: 0 };

  try {
    const chatIds = await setMembers(ADS_CHATS_KEY);
    let sent = 0;
    let failed = 0;
    let skipped = 0;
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

          // Результат прошлой отправки не был сохранён — не рискуем дублем.
          if (ad.inFlight && typeof ad.inFlight === 'object') {
            const startedAt = Number(ad.inFlight.startedAt) || now;
            advanceAfterInFlight(ad, startedAt);
            skipped++;
            changed = true;
            console.warn(
              '[ads] previous send result was not saved; duplicate skipped:',
              chatIdStr,
              ad.id
            );
            await refreshAdsLock(token);
            continue;
          }

          // Маркер до отправки: фиксируем попытку, чтобы при сбое saveAds после
          // отправки следующий запуск не отправил пост повторно.
          const startedAt = Date.now();
          ad.inFlight = { runAt: ad.nextRunAt, startedAt };
          ad.lastRunAt = startedAt;
          ad.updatedAt = startedAt;
          try {
            await saveAdsFn(chatIdStr, ads);
          } catch (error) {
            delete ad.inFlight;
            throw error;
          }

          let result;
          try {
            result = await sendAd(api, chatId, ad);
          } catch (error) {
            result = { ok: false, error: String(error?.message || error) };
          }
          const finishedAt = Date.now();
          ad.lastRunAt = finishedAt;
          ad.updatedAt = finishedAt;
          delete ad.inFlight;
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
              ad.nextRunAt = finishedAt + computeBackoffDelay(ad.retryCount, RETRY_BASE_MS, MAX_RETRY_DELAY_MS);
            }
          }
          changed = true;
          await refreshAdsLock(token);
        }
        if (changed) await saveAdsFn(chatIdStr, ads);
      } catch (error) {
        console.error('[ads] chat processing failed:', chatIdStr, error?.message || error);
      }
    }
    const deleted = await processDeletions(api, now);
    return { ok: true, sent, failed, skipped, deleted, chats: chatIds.length };
  } finally {
    await releaseAdsLock(token);
  }
}
