import type { AsbAd, AsbAdSendResult, AsbChatId, AsbManualSendResult, AsbStoredSendResult, AsbTelegramApi } from '@/types/domain.ts';
import { getAds, saveAds } from './repository.ts';
import { sendAd } from './delivery.ts';
import { acquireAdsLock, releaseAdsLock } from './lock.ts';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
  clearSendResult,
} from './send-state.ts';
import { applyAdSendResult, MANUAL_IN_FLIGHT_TTL_MS } from './result.ts';
import { logger } from '../logger.ts';

export { MANUAL_IN_FLIGHT_TTL_MS };

/** Ручная отправка поста из панели («Отправить сейчас»). */
export async function sendAdNow(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  id: string,
  {
    saveAdsFn = saveAds,
    force = false,
    now = Date.now(),
  }: { saveAdsFn?: (chatId: AsbChatId, ads: AsbAd[]) => Promise<unknown>; force?: boolean; now?: number } = {}
): Promise<AsbManualSendResult> {
  const token = await acquireAdsLock(3000);
  if (!token) return { ok: false, busy: true, code: 'api.ads.busy' };
  try {
    const ads = await getAds(chatId);
    const idx = ads.findIndex((a) => a.id === id);
    if (idx < 0) return { ok: false, code: 'api.postNotFound' };
    const ad = ads[idx];

    if (ad.manualInFlight && typeof ad.manualInFlight === 'object') {
      const key = ad.manualInFlight.idempotencyKey;
      let persisted: AsbStoredSendResult | null = null;
      if (key) {
        try {
          persisted = await getSendResult(chatId, ad.id, key);
        } catch (error) {
          const e = error as { message?: string } | null | undefined;
          logger.warn('[ads] read manual send result failed:', chatId, ad.id, e?.message || error);
        }
      }
      if (!persisted) {
        const startedAt = Number(ad.manualInFlight.startedAt) || 0;
        const stale = !startedAt || now - startedAt > MANUAL_IN_FLIGHT_TTL_MS;
        if (!force && !stale) {
          return {
            ok: false,
            pending: true,
            code: 'api.ads.manualPending',
            ad,
          };
        }
        logger.warn(
          '[ads] clearing stale manual send marker:',
          chatId,
          ad.id,
          force ? 'forced' : 'ttl expired'
        );
        delete ad.manualInFlight;
        ads[idx] = ad;
        await saveAdsFn(chatId, ads);
        if (key) await clearSendResult(chatId, ad.id, key);
      } else {
        const finishedAt = Number(persisted.finishedAt) || Date.now();
        if (persisted.ok) {
          applyAdSendResult(ad, persisted, finishedAt, { manual: true });
          ads[idx] = ad;
          await saveAdsFn(chatId, ads);
          await clearSendResult(chatId, ad.id, key ?? '');
          return { ok: true, ad, recovered: true };
        }
        // Известная ошибка прошлой попытки — фиксируем и разрешаем новую отправку.
        applyAdSendResult(ad, persisted, finishedAt, { manual: true });
        ads[idx] = ad;
        await saveAdsFn(chatId, ads);
        await clearSendResult(chatId, ad.id, key ?? '');
      }
    }

    const idempotencyKey = newIdempotencyKey();
    const startedAt = Date.now();
    ad.manualInFlight = { idempotencyKey, startedAt };
    ad.updatedAt = startedAt;
    ads[idx] = ad;
    // Маркер до отправки: при сбое сохранения после отправки повтор не отправит дубль.
    await saveAdsFn(chatId, ads);

    let result: AsbAdSendResult;
    try {
      result = await sendAd(api, chatId, ad);
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      result = { ok: false, error: String(e?.message || error) };
    }
    const finishedAt = Date.now();
    try {
      await saveSendResult(chatId, ad.id, idempotencyKey, { ...result, finishedAt });
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      logger.warn('[ads] save manual send result failed:', chatId, ad.id, e?.message || error);
    }
    applyAdSendResult(ad, result, finishedAt, { manual: true });
    ads[idx] = ad;
    await saveAdsFn(chatId, ads);
    await clearSendResult(chatId, ad.id, idempotencyKey);
    return result.ok ? { ok: true, ad } : { ok: false, error: ad.lastError, ad };
  } finally {
    await releaseAdsLock(token);
  }
}
