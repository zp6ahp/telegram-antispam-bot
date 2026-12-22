import { adToPayload, draftToPayload } from './adsFormat.js';

async function request(url, options) {
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), network: false, data };
  } catch {
    return { ok: false, network: true, data: {} };
  }
}

export function fetchAds(chatId) {
  return request(`/api/admin/ads?chatId=${chatId}`, { cache: 'no-store' });
}

export function saveAdRequest(draft, chatId) {
  return request('/api/admin/ads', {
    method: draft.id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftToPayload(draft, chatId)),
  });
}

export function toggleAdRequest(ad, chatId) {
  return request('/api/admin/ads', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(adToPayload(ad, chatId, { enabled: !(ad.enabled !== false) })),
  });
}

export function sendAdRequest(chatId, id) {
  return request('/api/admin/ads/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, id }),
  });
}

export function deleteAdRequest(chatId, id) {
  return request(`/api/admin/ads?chatId=${chatId}&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
