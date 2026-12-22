import { getAds, saveAds, ADS_BUSY_ERROR } from './repository.js';
import { sendAd } from './delivery.js';
import { acquireAdsLock, releaseAdsLock } from './lock.js';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
  clearSendResult,
} from './send-state.js';

/** Ручная отправка поста из панели («Отправить сейчас»). */
export async function sendAdNow(api, chatId, id, { saveAdsFn = saveAds } = {}) {
  const token = await acquireAdsLock(3000);
  if (!token) return { ok: false, busy: true, error: ADS_BUSY_ERROR };
  try {
    const ads = await getAds(chatId);
    const idx = ads.findIndex((a) => a.id === id);
    if (idx < 0) return { ok: false, error: 'Пост не найден.' };
    const ad = ads[idx];

    if (ad.manualInFlight && typeof ad.manualInFlight === 'object') {
      const key = ad.manualInFlight.idempotencyKey;
      let persisted = null;
      if (key) {
        try {
          persisted = await getSendResult(chatId, ad.id, key);
        } catch (error) {
          console.warn('[ads] read manual send result failed:', chatId, ad.id, error?.message || error);
        }
      }
      if (!persisted) {
        return {
          ok: false,
          pending: true,
          error:
            'Предыдущая ручная отправка не подтверждена (результат не сохранён). Проверьте чат перед повтором.',
          ad,
        };
      }
      delete ad.manualInFlight;
      ad.lastRunAt = Number(persisted.finishedAt) || Date.now();
      ad.updatedAt = Date.now();
      if (persisted.ok) {
        ad.sentCount = (Number(ad.sentCount) || 0) + 1;
        ad.lastError = '';
        ad.retryCount = 0;
        if (persisted.messageId !== undefined && persisted.messageId !== null) {
          ad.lastMessageId = persisted.messageId;
        }
        if (ad.schedule?.type === 'once') {
          ad.enabled = false;
          ad.nextRunAt = 0;
        }
        ads[idx] = ad;
        await saveAdsFn(chatId, ads);
        await clearSendResult(chatId, ad.id, key);
        return { ok: true, ad, recovered: true };
      }
      // Известная ошибка прошлой попытки — фиксируем и разрешаем новую отправку.
      ad.lastError = persisted.error || ad.lastError || 'Ошибка отправки';
      ads[idx] = ad;
      await saveAdsFn(chatId, ads);
      await clearSendResult(chatId, ad.id, key);
    }

    const idempotencyKey = newIdempotencyKey();
    const startedAt = Date.now();
    ad.manualInFlight = { idempotencyKey, startedAt };
    ad.updatedAt = startedAt;
    ads[idx] = ad;
    // Маркер до отправки: при сбое сохранения после отправки повтор не отправит дубль.
    await saveAdsFn(chatId, ads);

    const result = await sendAd(api, chatId, ad);
    const now = Date.now();
    try {
      await saveSendResult(chatId, ad.id, idempotencyKey, { ...result, finishedAt: now });
    } catch (error) {
      console.warn('[ads] save manual send result failed:', chatId, ad.id, error?.message || error);
    }
    delete ad.manualInFlight;
    ad.lastRunAt = now;
    ad.updatedAt = now;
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
      }
    } else {
      ad.lastError = result.error || 'Ошибка отправки';
    }
    ads[idx] = ad;
    await saveAdsFn(chatId, ads);
    await clearSendResult(chatId, ad.id, idempotencyKey);
    return result.ok ? { ok: true, ad } : { ok: false, error: ad.lastError, ad };
  } finally {
    await releaseAdsLock(token);
  }
}
