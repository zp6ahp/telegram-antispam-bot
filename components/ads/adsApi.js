import { apiRequest } from '../apiRequest.js';
import { adToPayload, draftToPayload } from './adsSerialize.js';

export function fetchAds(chatId) {
  return apiRequest(`/api/admin/ads?chatId=${chatId}`, { cache: 'no-store' });
}

export function saveAdRequest(draft, chatId) {
  return apiRequest('/api/admin/ads', {
    method: draft.id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftToPayload(draft, chatId)),
  });
}

export function toggleAdRequest(ad, chatId) {
  return apiRequest('/api/admin/ads', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(adToPayload(ad, chatId, { enabled: !(ad.enabled !== false) })),
  });
}

export function sendAdRequest(chatId, id, { force = false } = {}) {
  return apiRequest('/api/admin/ads/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, id, ...(force ? { force: true } : {}) }),
  });
}

export function deleteAdRequest(chatId, id) {
  return apiRequest(`/api/admin/ads?chatId=${chatId}&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
