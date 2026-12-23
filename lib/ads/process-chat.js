import { setRemove } from '../store.js';
import { getAds } from './repository.js';
import { computeNextRun } from './schedule.js';
import { ADS_CHATS_KEY } from './keys.js';
import { sendAd } from './delivery.js';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
  clearSendResult,
} from './send-state.js';
import { applyAdSendResult } from './result.js';

export const INFLIGHT_STALE_TTL_MS = 30 * 60 * 1000;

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
 * Обрабатывает все посты одного чата, у которых наступило время отправки.
 * Ошибки сохранения пробрасываются наверх — изоляция по чатам в runner.js.
 */
export async function processChatAds({ api, chatIdStr, now, saveAdsFn, refreshLock }) {
  const ads = await getAds(chatIdStr);
  if (!ads.length) {
    await setRemove(ADS_CHATS_KEY, chatIdStr);
    return { sent: 0, failed: 0, skipped: 0, recovered: 0 };
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let recovered = 0;
  let changed = false;
  const resultKeys = [];
  const chatId = Number(chatIdStr);

  for (const ad of ads) {
    if (!ad.enabled) continue;
    if (!ad.nextRunAt || ad.nextRunAt > now) continue;

    if (ad.inFlight && typeof ad.inFlight === 'object') {
      const startedAt = Number(ad.inFlight.startedAt) || now;
      const key = ad.inFlight.idempotencyKey;
      let persisted = null;
      if (key) {
        try {
          persisted = await getSendResult(chatIdStr, ad.id, key);
        } catch (error) {
          console.warn('[ads] read send result failed:', chatIdStr, ad.id, error?.message || error);
        }
      }
      if (persisted) {
        applyAdSendResult(ad, persisted, Number(persisted.finishedAt) || startedAt);
        recovered++;
        resultKeys.push({ adId: ad.id, key });
        changed = true;
        await refreshLock?.();
        continue;
      }
      if (now - startedAt > INFLIGHT_STALE_TTL_MS) {
        // Устаревший маркер без результата: сбрасываем и пробуем отправить заново.
        console.warn('[ads] stale in-flight marker cleared, retrying send:', chatIdStr, ad.id);
        delete ad.inFlight;
        changed = true;
      } else {
        // Результат неизвестен — не рискуем дублем, сдвигаем расписание.
        advanceAfterUnknownInFlight(ad, startedAt);
        skipped++;
        changed = true;
        console.warn('[ads] previous send result was not saved; duplicate skipped:', chatIdStr, ad.id);
        await refreshLock?.();
        continue;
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
    try {
      await saveSendResult(chatIdStr, ad.id, idempotencyKey, { ...result, finishedAt });
      resultKeys.push({ adId: ad.id, key: idempotencyKey });
    } catch (error) {
      console.warn('[ads] save send result failed:', chatIdStr, ad.id, error?.message || error);
    }
    applyAdSendResult(ad, result, finishedAt);
    if (result.ok) sent++;
    else failed++;
    changed = true;
    await refreshLock?.();
  }

  if (changed) {
    try {
      await saveAdsFn(chatIdStr, ads);
    } catch (error) {
      error.partial = { sent, failed, skipped, recovered };
      throw error;
    }
  }
  for (const { adId, key } of resultKeys) {
    await clearSendResult(chatIdStr, adId, key);
  }
  return { sent, failed, skipped, recovered };
}
