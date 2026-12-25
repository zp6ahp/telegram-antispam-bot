import { apiRequest } from '../apiRequest.js';

export function fetchSystem() {
  return apiRequest('/api/admin/system', { cache: 'no-store' });
}

export function putSystem(/** @type {any} */ payload) {
  return apiRequest('/api/admin/system', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function applyWebhookRequest() {
  return apiRequest('/api/admin/system/webhook', { method: 'POST' });
}
