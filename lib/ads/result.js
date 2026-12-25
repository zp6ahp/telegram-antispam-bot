import { computeNextRun } from './schedule.js';
import { computeBackoffDelay } from '../backoff.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

export const RETRY_BASE_MS = 5 * 60 * 1000;
export const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
export const MAX_AD_RETRIES = 5;
export const INFLIGHT_STALE_TTL_MS = 30 * 60 * 1000;
export const MANUAL_IN_FLIGHT_TTL_MS = 10 * 60 * 1000;

/**
 * Применяет результат отправки к посту.
 * manual=true не меняет расписание и не наращивает retryCount (ручная отправка).
 */
/**
 * @param {AsbAd} ad
 * @param {AsbAdSendResult} result
 * @param {number} finishedAt
 * @param {{ manual?: boolean }} [options]
 * @returns {AsbAd}
 */
export function applyAdSendResult(ad, result, finishedAt, { manual = false } = {}) {
  ad.lastRunAt = finishedAt;
  ad.updatedAt = Date.now();
  if (result.ok) {
    ad.sentCount = (Number(ad.sentCount) || 0) + 1;
    ad.lastError = '';
    ad.retryCount = 0;
    if (result.messageId !== undefined && result.messageId !== null) {
      ad.lastMessageId = result.messageId;
    }
    if (ad.schedule?.type === 'once') {
      ad.enabled = false;
      ad.nextRunAt = 0;
    } else if (!manual) {
      ad.nextRunAt = computeNextRun(ad.schedule, finishedAt);
    }
  } else {
    ad.lastError = result.error || t(DEFAULT_LOCALE, 'api.ads.sendError');
    if (!manual) {
      ad.retryCount = (Number(ad.retryCount) || 0) + 1;
      if (ad.retryCount >= MAX_AD_RETRIES) {
        ad.enabled = false;
        ad.nextRunAt = 0;
      } else {
        ad.nextRunAt =
          finishedAt + computeBackoffDelay(ad.retryCount, RETRY_BASE_MS, MAX_RETRY_DELAY_MS);
      }
    }
  }
  if (manual) delete ad.manualInFlight;
  else delete ad.inFlight;
  return ad;
}
