import { getJSON, setJSON, withLock } from './store.js';
import { sanitizeSettings, mergeSettings } from './settings.js';
import { getChatInfo } from './chatdata/info.js';

// Чаты, добавленные до раскатки i18n, получают русский язык, если настройки ещё не сохранялись.
export const I18N_ROLLOUT_AT = Date.parse('2026-12-24T00:00:00Z');

/** @param {any} chatId @returns {Promise<AsbSettings>} */
export async function getSettings(chatId) {
  const raw = await getJSON(`chat:settings:${chatId}`, null);
  if (raw && typeof raw === 'object') return sanitizeSettings(raw);
  let legacy = false;
  try {
    const info = await getChatInfo(chatId);
    const addedAt = Number(info?.addedAt) || 0;
    legacy = Boolean(info && addedAt > 0 && addedAt < I18N_ROLLOUT_AT);
  } catch {
    legacy = false;
  }
  return sanitizeSettings(legacy ? { __legacy: true } : {});
}

/**
 * @param {any} chatId
 * @param {Record<string, any> | null | undefined} patch
 * @returns {Promise<AsbSettings>}
 */
export async function saveSettings(chatId, patch) {
  return withLock(`lock:settings:${String(chatId)}`, async () => {
    const current = await getSettings(chatId);
    const next = mergeSettings(current, patch);
    await setJSON(`chat:settings:${chatId}`, next);
    return next;
  });
}
