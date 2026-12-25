import crypto from 'node:crypto';
import { getJSON, setJSON, kvDel } from '../store.ts';

export const SEND_RESULT_TTL_SEC = 7 * 24 * 3600;

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function sendResultKey(chatId: any, adId: any, key: any): string {
  return `ads:send-result:${String(chatId)}:${String(adId)}:${String(key)}`;
}

/** Сохраняет результат отправки отдельно от ads:<chatId>, чтобы пережить сбой saveAds. */
export async function saveSendResult(chatId: any, adId: any, key: any, result: AsbAdSendResult): Promise<void> {
  await setJSON(
    sendResultKey(chatId, adId, key),
    {
      ok: Boolean(result.ok),
      messageId: result.messageId ?? null,
      error: result.error ? String(result.error).slice(0, 300) : '',
      finishedAt: Number(result.finishedAt) || Date.now(),
    },
    SEND_RESULT_TTL_SEC
  );
}

export async function getSendResult(chatId: any, adId: any, key: any): Promise<AsbStoredSendResult | null> {
  if (!key) return null;
  const raw = await getJSON(sendResultKey(chatId, adId, key), null);
  return raw && typeof raw === 'object' ? (raw as AsbStoredSendResult) : null;
}

export async function clearSendResult(chatId: any, adId: any, key: any): Promise<void> {
  if (!key) return;
  try {
    await kvDel(sendResultKey(chatId, adId, key));
  } catch {
    /* ignore cleanup failure */
  }
}
