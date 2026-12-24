import { getAds, saveAds } from './repository.js';
import { sendAd } from './delivery.js';
import { acquireAdsLock, releaseAdsLock } from './lock.js';
import {
  newIdempotencyKey,
  saveSendResult,
  getSendResult,
  clearSendResult,
} from './send-state.js';
import { applyAdSendResult, MANUAL_IN_FLIGHT_TTL_MS } from './result.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

export { MANUAL_IN_FLIGHT_TTL_MS };

/** Ручная отправка поста из панели («Отправить сейчас»). */
export async function sendAdNow(api, chatId, id, { saveAdsFn = saveAds, force = false, now = Date.now(), locale = DEFAULT_LOCALE } = {}) {
  const token = await acquireAdsLock(3000);
  if (!token) return { ok: false, busy: true, error: t(locale, 'api.ads.busy') };
  try {
    const ads = await getAds(chatId);
    const idx = ads.findIndex((a) => a.id === id);
    if (idx < 0) return { ok: false, error: t(locale, 'api.postNotFound') };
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
        const startedAt = Number(ad.manualInFlight.startedAt) || 0;
        const stale = !startedAt || now - startedAt > MANUAL_IN_FLIGHT_TTL_MS;
        if (!force && !stale) {
          return {
            ok: false,
            pending: true,
            error: t(locale, 'api.ads.manualPending'),
            ad,
          };
        }
        console.warn(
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
          await clearSendResult(chatId, ad.id, key);
          return { ok: true, ad, recovered: true };
        }
        // Известная ошибка прошлой попытки — фиксируем и разрешаем новую отправку.
        applyAdSendResult(ad, persisted, finishedAt, { manual: true });
        ads[idx] = ad;
        await saveAdsFn(chatId, ads);
        await clearSendResult(chatId, ad.id, key);
      }
    }

    const idempotencyKey = newIdempotencyKey();
    const startedAt = Date.now();
    ad.manualInFlight = { idempotencyKey, startedAt };
    ad.updatedAt = startedAt;
    ads[idx] = ad;
    // Маркер до отправки: при сбое сохранения после отправки повтор не отправит дубль.
    await saveAdsFn(chatId, ads);

    let result;
    try {
      result = await sendAd(api, chatId, ad);
    } catch (error) {
      result = { ok: false, error: String(error?.message || error) };
    }
    const finishedAt = Date.now();
    try {
      await saveSendResult(chatId, ad.id, idempotencyKey, { ...result, finishedAt });
    } catch (error) {
      console.warn('[ads] save manual send result failed:', chatId, ad.id, error?.message || error);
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
