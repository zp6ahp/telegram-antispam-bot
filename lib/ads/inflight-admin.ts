import type { AsbAd, AsbChatId, AsbStoredSendResult } from '@/types/domain.ts';
import { setMembers } from '../store.ts';
import { getAds, saveAds } from './repository.ts';
import { ADS_CHATS_KEY } from './keys.ts';
import { getSendResult, clearSendResult } from './send-state.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

export interface InflightAdInfo {
  chatId: string;
  adId: string;
  name: string;
  kind: 'cron' | 'manual';
  startedAt: number;
  idempotencyKey: string;
  hasResult: boolean;
  resultOk: boolean | null;
  messageId: number | null;
}

/** Возвращает список постов с незавершёнными маркерами inFlight/manualInFlight. */
export async function listInflightAds({ chatId = null }: { chatId?: AsbChatId | null } = {}): Promise<InflightAdInfo[]> {
  const ids: string[] = chatId !== null && chatId !== undefined ? [String(chatId)] : await setMembers(ADS_CHATS_KEY);
  const items: InflightAdInfo[] = [];
  for (const id of ids) {
    const ads = await getAds(id);
    for (const ad of ads) {
      const marker = ad.inFlight || ad.manualInFlight;
      if (!marker) continue;
      let result: AsbStoredSendResult | null = null;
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
export async function clearAdInflight(
  chatId: AsbChatId,
  adId: string,
  { saveAdsFn = saveAds }: { saveAdsFn?: (chatId: AsbChatId, ads: AsbAd[]) => Promise<unknown> } = {}
): Promise<{ ok: boolean; code?: string; cleared?: boolean; ad?: AsbAd }> {
  const ads = await getAds(chatId);
  const idx = ads.findIndex((a) => a.id === adId);
  if (idx < 0) return { ok: false, code: 'api.postNotFound' };
  const ad = ads[idx];
  const keys = [ad.inFlight?.idempotencyKey, ad.manualInFlight?.idempotencyKey].filter((key): key is string => Boolean(key));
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
