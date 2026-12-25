import type { AsbAd } from '@/types/domain.ts';
import type { AsbAdDraft, AsbApiResult } from '@/types/ui.ts';
import { apiRequest } from '../apiRequest.tsx';
import { adToPayload, draftToPayload } from './adsSerialize.tsx';

export function fetchAds(chatId: number | string): Promise<AsbApiResult> {
  return apiRequest(`/api/admin/ads?chatId=${chatId}`, { cache: 'no-store' });
}

export function saveAdRequest(draft: AsbAdDraft, chatId: number | string): Promise<AsbApiResult> {
  return apiRequest('/api/admin/ads', {
    method: draft.id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftToPayload(draft, chatId)),
  });
}

export function toggleAdRequest(ad: AsbAd, chatId: number | string): Promise<AsbApiResult> {
  return apiRequest('/api/admin/ads', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(adToPayload(ad, chatId, { enabled: !(ad.enabled !== false) })),
  });
}

export function sendAdRequest(
  chatId: number | string,
  id: string,
  { force = false }: { force?: boolean } = {}
): Promise<AsbApiResult> {
  return apiRequest('/api/admin/ads/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, id, ...(force ? { force: true } : {}) }),
  });
}

export function deleteAdRequest(chatId: number | string, id: string): Promise<AsbApiResult> {
  return apiRequest(`/api/admin/ads?chatId=${chatId}&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
