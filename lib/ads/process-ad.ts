import type { AsbAd, AsbAdSendResult, AsbProcessAdInput, AsbStoredSendResult } from '@/types/domain.ts';
import { computeNextRun } from './schedule.ts';
import { sendAd } from './delivery.ts';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
} from './send-state.ts';
import { applyAdSendResult, INFLIGHT_STALE_TTL_MS } from './result.ts';
import { logger } from '../logger.ts';

export { INFLIGHT_STALE_TTL_MS };

function advanceAfterUnknownInFlight(ad: AsbAd, startedAt: number): void {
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
}: AsbProcessAdInput): Promise<'sent' | 'failed' | 'skipped' | 'recovered' | null> {
  if (!ad.enabled) return null;
  if (!ad.nextRunAt || ad.nextRunAt > now) return null;

  if (ad.inFlight && typeof ad.inFlight === 'object') {
    const startedAt = Number(ad.inFlight.startedAt) || now;
    const key = ad.inFlight.idempotencyKey;
    let persisted: AsbStoredSendResult | null = null;
    if (key) {
      try {
        persisted = await getSendResult(chatIdStr, ad.id, key);
      } catch (error) {
        const e = error as { message?: string } | null | undefined;
        logger.warn('[ads] read send result failed:', chatIdStr, ad.id, e?.message || error);
      }
    }
    if (persisted) {
      applyAdSendResult(ad, persisted, Number(persisted.finishedAt) || startedAt);
      resultKeys.push({ adId: ad.id, key: key as string });
      await refreshLock?.();
      return 'recovered';
    }
    if (now - startedAt > INFLIGHT_STALE_TTL_MS) {
      // Устаревший маркер без результата: сбрасываем и пробуем отправить заново.
      logger.warn('[ads] stale in-flight marker cleared, retrying send:', chatIdStr, ad.id);
      delete ad.inFlight;
    } else {
      // Результат неизвестен — не рискуем дублем, сдвигаем расписание.
      advanceAfterUnknownInFlight(ad, startedAt);
      logger.warn('[ads] previous send result was not saved; duplicate skipped:', chatIdStr, ad.id);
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
  } catch (error) {
    delete ad.inFlight;
    throw error;
  }

  let result: AsbAdSendResult;
  try {
    result = await sendAd(api, chatId, ad);
  } catch (error) {
    const e = error as { message?: string } | null | undefined;
    result = { ok: false, error: String(e?.message || error) };
  }
  const finishedAt = Date.now();
  try {
    await saveSendResult(chatIdStr, ad.id, idempotencyKey, { ...result, finishedAt });
    resultKeys.push({ adId: ad.id, key: idempotencyKey });
  } catch (error) {
    const e = error as { message?: string } | null | undefined;
    logger.warn('[ads] save send result failed:', chatIdStr, ad.id, e?.message || error);
  }
  applyAdSendResult(ad, result, finishedAt);
  await refreshLock?.();
  return result.ok ? 'sent' : 'failed';
}
