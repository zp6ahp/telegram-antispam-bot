import { setMembers } from '../store.js';
import { getAds, saveAds } from './repository.js';
import { ADS_CHATS_KEY } from './keys.js';
import { getSendResult, clearSendResult } from './send-state.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/** Возвращает список постов с незавершёнными маркерами inFlight/manualInFlight. */
export async function listInflightAds({ chatId = null } = {}) {
  const ids = chatId !== null && chatId !== undefined ? [String(chatId)] : await setMembers(ADS_CHATS_KEY);
  const items = [];
  for (const id of ids) {
    const ads = await getAds(id);
    for (const ad of ads) {
      const marker = ad.inFlight || ad.manualInFlight;
      if (!marker) continue;
      let result = null;
      if (marker.idempotencyKey) {
        try {
          result = await getSendResult(id, ad.id, marker.idempotencyKey);
        } catch {
          result = null;
        }
      }
      items.push({
        chatId: id,
        adId: ad.id,
        name: ad.name || t(DEFAULT_LOCALE, 'common.unnamed'),
        kind: ad.inFlight ? 'cron' : 'manual',
        startedAt: Number(marker.startedAt) || 0,
        idempotencyKey: marker.idempotencyKey || '',
        hasResult: Boolean(result),
        resultOk: result ? Boolean(result.ok) : null,
        messageId: result?.messageId ?? null,
      });
    }
  }
  return items;
}

/** Сбрасывает маркеры inFlight/manualInFlight и связанные ключи результата у поста. */
export async function clearAdInflight(/** @type {any} */ chatId, /** @type {any} */ adId, { saveAdsFn = saveAds } = {}) {
  const ads = await getAds(chatId);
  const idx = ads.findIndex((a) => a.id === adId);
  if (idx < 0) return { ok: false, code: 'api.postNotFound' };
  const ad = ads[idx];
  const keys = [ad.inFlight?.idempotencyKey, ad.manualInFlight?.idempotencyKey].filter(Boolean);
  const had = Boolean(ad.inFlight || ad.manualInFlight);
  delete ad.inFlight;
  delete ad.manualInFlight;
  ad.updatedAt = Date.now();
  ads[idx] = ad;
  await saveAdsFn(chatId, ads);
  for (const key of new Set(keys)) {
    await clearSendResult(chatId, ad.id, key);
  }
  return { ok: true, cleared: had, ad };
}
