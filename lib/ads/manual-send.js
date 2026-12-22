import { getAds, saveAds } from './repository.js';
import { sendAd } from './delivery.js';
import { acquireAdsLock, releaseAdsLock } from './lock.js';

const ADS_BUSY_ERROR = 'Сейчас выполняется другой запуск рекламы, попробуйте через несколько секунд.';

/** Ручная отправка поста из панели («Отправить сейчас»). */
export async function sendAdNow(api, chatId, id) {
  const token = await acquireAdsLock(3000);
  if (!token) return { ok: false, error: ADS_BUSY_ERROR };
  try {
    const ads = await getAds(chatId);
    const idx = ads.findIndex((a) => a.id === id);
    if (idx < 0) return { ok: false, error: 'Пост не найден.' };
    const ad = ads[idx];
    const result = await sendAd(api, chatId, ad);
    const now = Date.now();
    ad.lastRunAt = now;
    ad.updatedAt = now;
    if (result.ok) {
      ad.sentCount = (Number(ad.sentCount) || 0) + 1;
      ad.lastError = '';
      if (ad.schedule?.type === 'once') {
        ad.enabled = false;
        ad.nextRunAt = 0;
      }
    } else {
      ad.lastError = result.error || 'Ошибка отправки';
    }
    ads[idx] = ad;
    await saveAds(chatId, ads);
    return result.ok ? { ok: true, ad } : { ok: false, error: ad.lastError, ad };
  } finally {
    await releaseAdsLock(token);
  }
}
