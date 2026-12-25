import type { AsbApiResult } from '@/types/ui.ts';
/** Единый JSON-клиент для API панели: { ok, status, data, network }. */
export async function apiRequest(url: string, options?: RequestInit): Promise<AsbApiResult> {
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), status: res.status, data, network: false };
  } catch {
    return { ok: false, status: 0, data: {}, network: true };
  }
}
