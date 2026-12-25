import type { AsbChatId, AsbSettings } from '@/types/domain.ts';
import { getJSON, setJSON, withLock } from './store.ts';
import { sanitizeSettings, mergeSettings } from './settings.ts';
import { getChatInfo } from './chatdata/info.ts';

// Чаты, добавленные до раскатки i18n, получают русский язык, если настройки ещё не сохранялись.
export const I18N_ROLLOUT_AT = Date.parse('2026-12-24T00:00:00Z');

export async function getSettings(chatId: AsbChatId): Promise<AsbSettings> {
  const raw = await getJSON<Record<string, unknown>>(`chat:settings:${chatId}`, null);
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

export async function saveSettings(chatId: AsbChatId, patch: unknown): Promise<AsbSettings> {
  return withLock(`lock:settings:${String(chatId)}`, async () => {
    const current = await getSettings(chatId);
    const next = mergeSettings(current, patch);
    await setJSON(`chat:settings:${chatId}`, next);
    return next;
  });
}
