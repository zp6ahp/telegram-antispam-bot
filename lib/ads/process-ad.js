import { computeNextRun } from './schedule.js';
import { sendAd } from './delivery.js';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
} from './send-state.js';
import { applyAdSendResult, INFLIGHT_STALE_TTL_MS } from './result.js';

export { INFLIGHT_STALE_TTL_MS };

/** @param {AsbAd} ad @param {number} startedAt @returns {void} */
function advanceAfterUnknownInFlight(ad, startedAt) {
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
 * Обрабатывает один пост: проверяет inFlight/результат, при необходимости отправляет.
 * Возвращает 'sent' | 'failed' | 'skipped' | 'recovered' | null (если пост не подлежит обработке).
 * @param {AsbProcessAdInput} input
 * @returns {Promise<'sent' | 'failed' | 'skipped' | 'recovered' | null>}
 */
export async function processAd({
  api,
  chatIdStr,
  chatId,
  ad,
  ads,
  now,
  saveAdsFn,
  refreshLock,
  resultKeys,
}) {
  if (!ad.enabled) return null;
  if (!ad.nextRunAt || ad.nextRunAt > now) return null;

  if (ad.inFlight && typeof ad.inFlight === 'object') {
    const startedAt = Number(ad.inFlight.startedAt) || now;
    const key = ad.inFlight.idempotencyKey;
    /** @type {AsbStoredSendResult | null} */
    let persisted = null;
    if (key) {
      try {
        persisted = await getSendResult(chatIdStr, ad.id, key);
      } catch (/** @type {any} */ error) {
        console.warn('[ads] read send result failed:', chatIdStr, ad.id, error?.message || error);
      }
    }
    if (persisted) {
      applyAdSendResult(ad, persisted, Number(persisted.finishedAt) || startedAt);
      resultKeys.push({ adId: ad.id, key: /** @type {string} */ (key) });
      await refreshLock?.();
      return 'recovered';
    }
    if (now - startedAt > INFLIGHT_STALE_TTL_MS) {
      // Устаревший маркер без результата: сбрасываем и пробуем отправить заново.
      console.warn('[ads] stale in-flight marker cleared, retrying send:', chatIdStr, ad.id);
      delete ad.inFlight;
    } else {
      // Результат неизвестен — не рискуем дублем, сдвигаем расписание.
      advanceAfterUnknownInFlight(ad, startedAt);
      console.warn('[ads] previous send result was not saved; duplicate skipped:', chatIdStr, ad.id);
      await refreshLock?.();
      return 'skipped';
    }
  }

  // Маркер до отправки: фиксируем попытку и идемпотентный ключ.
  const startedAt = Date.now();
  const idempotencyKey = newIdempotencyKey();
  ad.inFlight = { runAt: ad.nextRunAt, startedAt, idempotencyKey };
  ad.lastRunAt = startedAt;
  ad.updatedAt = startedAt;
  try {
    await saveAdsFn(chatIdStr, ads);
  } catch (/** @type {any} */ error) {
    delete ad.inFlight;
    throw error;
  }

  /** @type {AsbAdSendResult} */
  let result;
  try {
    result = await sendAd(api, chatId, ad);
  } catch (/** @type {any} */ error) {
    result = { ok: false, error: String(error?.message || error) };
  }
  const finishedAt = Date.now();
  try {
    await saveSendResult(chatIdStr, ad.id, idempotencyKey, { ...result, finishedAt });
    resultKeys.push({ adId: ad.id, key: idempotencyKey });
  } catch (/** @type {any} */ error) {
    console.warn('[ads] save send result failed:', chatIdStr, ad.id, error?.message || error);
  }
  applyAdSendResult(ad, result, finishedAt);
  await refreshLock?.();
  return result.ok ? 'sent' : 'failed';
}
