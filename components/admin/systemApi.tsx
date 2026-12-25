import type { AsbApiResult } from '@/types/ui.ts';
import { apiRequest } from '../apiRequest.tsx';

export function fetchSystem() {
  return apiRequest('/api/admin/system', { cache: 'no-store' });
}

export function putSystem(payload: Record<string, unknown>): Promise<AsbApiResult> {
  return apiRequest('/api/admin/system', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function applyWebhookRequest() {
  return apiRequest('/api/admin/system/webhook', { method: 'POST' });
}
