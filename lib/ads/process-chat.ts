import type { AsbAd, AsbChatAdsResult, AsbChatId, AsbStoredSendResult, AsbTelegramApi } from '@/types/domain.ts';
import { setRemove } from '../store.ts';
import { getAds } from './repository.ts';
import { ADS_CHATS_KEY } from './keys.ts';
import { getSendResult, clearSendResult } from './send-state.ts';
import { applyAdSendResult, MANUAL_IN_FLIGHT_TTL_MS } from './result.ts';
import { processAd } from './process-ad.ts';
import { logger } from '../logger.ts';
export { INFLIGHT_STALE_TTL_MS } from './process-ad.ts';

/**
 * Фоновая очистка/восстановление ручных отправок:
 * - если результат сохранился — применяем его и очищаем маркер;
 * - если маркер старше TTL и результата нет — сбрасываем маркер.
 */
async function cleanupManualInFlight(
  ads: AsbAd[],
  chatIdStr: string,
  now: number,
  resultKeys: { adId: string; key: string }[]
): Promise<{ changed: boolean; recovered: number }> {
  let changed = false;
  let recovered = 0;
  for (const ad of ads) {
    if (!ad.manualInFlight || typeof ad.manualInFlight !== 'object') continue;
    const startedAt = Number(ad.manualInFlight.startedAt) || 0;
    const key = ad.manualInFlight.idempotencyKey;
    let persisted: AsbStoredSendResult | null = null;
    if (key) {
      try {
        persisted = await getSendResult(chatIdStr, ad.id, key);
      } catch (error) {
        const e = error as { message?: string } | null | undefined;
        logger.warn('[ads] read manual send result failed:', chatIdStr, ad.id, e?.message || error);
      }
    }
    if (persisted) {
      applyAdSendResult(ad, persisted, Number(persisted.finishedAt) || startedAt, { manual: true });
      resultKeys.push({ adId: ad.id, key: key as string });
      recovered++;
      changed = true;
      logger.warn('[ads] manual send result recovered by cron:', chatIdStr, ad.id);
    } else if (!startedAt || now - startedAt > MANUAL_IN_FLIGHT_TTL_MS) {
      delete ad.manualInFlight;
      ad.updatedAt = now;
      changed = true;
      logger.warn('[ads] stale manual in-flight marker cleared by cron:', chatIdStr, ad.id);
    }
  }
  return { changed, recovered };
}

/** Обрабатывает все посты одного чата: ручные маркеры + посты по расписанию. */
export async function processChatAds({
  api,
  chatIdStr,
  now,
  saveAdsFn,
  refreshLock,
}: {
  api: AsbTelegramApi;
  chatIdStr: string;
  now: number;
  saveAdsFn: (chatId: AsbChatId, ads: AsbAd[]) => Promise<unknown>;
  refreshLock: () => Promise<unknown>;
}): Promise<AsbChatAdsResult> {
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
  const resultKeys: { adId: string; key: string }[] = [];
  const chatId = Number(chatIdStr);

  const manualCleanup = await cleanupManualInFlight(ads, chatIdStr, now, resultKeys);
  if (manualCleanup.changed) changed = true;
  recovered += manualCleanup.recovered;

  for (const ad of ads) {
    const outcome = await processAd({
      api,
      chatIdStr,
      chatId,
      ad,
      ads,
      now,
      saveAdsFn,
      refreshLock,
      resultKeys,
    });
    if (!outcome) continue;
    changed = true;
    if (outcome === 'sent') sent++;
    else if (outcome === 'failed') failed++;
    else if (outcome === 'skipped') skipped++;
    else if (outcome === 'recovered') recovered++;
  }

  if (changed) {
    try {
      await saveAdsFn(chatIdStr, ads);
    } catch (error) {
      (error as { partial?: AsbChatAdsResult }).partial = { sent, failed, skipped, recovered };
      throw error;
    }
  }
  for (const { adId, key } of resultKeys) {
    await clearSendResult(chatIdStr, adId, key);
  }
  return { sent, failed, skipped, recovered };
}
