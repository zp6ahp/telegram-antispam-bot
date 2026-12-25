import crypto from 'node:crypto';
import { getJSON, setJSON, kvDel } from '../store.js';

export const SEND_RESULT_TTL_SEC = 7 * 24 * 3600;

export function newIdempotencyKey() {
  return crypto.randomUUID();
}

export function sendResultKey(/** @type {any} */ chatId, /** @type {any} */ adId, /** @type {any} */ key) {
  return `ads:send-result:${String(chatId)}:${String(adId)}:${String(key)}`;
}

/** Сохраняет результат отправки отдельно от ads:<chatId>, чтобы пережить сбой saveAds. */
/** @param {any} chatId @param {any} adId @param {any} key @param {AsbAdSendResult} result @returns {Promise<void>} */
export async function saveSendResult(chatId, adId, key, result) {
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

/** @param {any} chatId @param {any} adId @param {any} key @returns {Promise<AsbStoredSendResult | null>} */
export async function getSendResult(chatId, adId, key) {
  if (!key) return null;
  const raw = await getJSON(sendResultKey(chatId, adId, key), null);
  return raw && typeof raw === 'object' ? raw : null;
}

export async function clearSendResult(/** @type {any} */ chatId, /** @type {any} */ adId, /** @type {any} */ key) {
  if (!key) return;
  try {
    await kvDel(sendResultKey(chatId, adId, key));
  } catch {
    /* ignore cleanup failure */
  }
}
