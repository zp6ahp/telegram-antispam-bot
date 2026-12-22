import { getJSON, setJSON, withLock } from './store.js';
import { sanitizeSettings, mergeSettings } from './settings.js';

export async function getSettings(chatId) {
  const raw = await getJSON(`chat:settings:${chatId}`, null);
  return sanitizeSettings(raw || {});
}

export async function saveSettings(chatId, patch) {
  return withLock(`lock:settings:${String(chatId)}`, async () => {
    const current = await getSettings(chatId);
    const next = mergeSettings(current, patch);
    await setJSON(`chat:settings:${chatId}`, next);
    return next;
  });
}
