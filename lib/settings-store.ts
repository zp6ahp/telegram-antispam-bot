import type { AsbChatId, AsbSettings } from '@/types/domain.ts';
import { getJSON, setJSON, withLock } from './store.ts';
import { sanitizeSettings, mergeSettings } from './settings.ts';
import { getChatInfo } from './chatdata/info.ts';

// Чаты, добавленные до раскатки i18n, получают русский язык, если настройки ещё не сохранялись.
export const I18N_ROLLOUT_AT = Date.parse('2026-12-24T00:00:00Z');

const DEFAULT_SETTINGS_CACHE_MS = 3000;

interface SettingsCacheEntry {
  value: AsbSettings;
  expiresAt: number;
}

const settingsCache = new Map<string, SettingsCacheEntry>();
const settingsEpoch = new Map<string, number>();

function settingsCacheTtlMs(): number {
  const raw = process.env.ASB_SETTINGS_CACHE_MS;
  if (raw !== undefined && raw !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return process.env.NODE_ENV === 'production' ? DEFAULT_SETTINGS_CACHE_MS : 0;
}

/** Сбрасывает TTL-кэш настроек одного чата (или всех чатов). */
export function invalidateSettingsCache(chatId?: AsbChatId): void {
  if (chatId === undefined) {
    settingsCache.clear();
    for (const key of settingsEpoch.keys()) settingsEpoch.set(key, (settingsEpoch.get(key) ?? 0) + 1);
    return;
  }
  const id = String(chatId);
  settingsCache.delete(id);
  settingsEpoch.set(id, (settingsEpoch.get(id) ?? 0) + 1);
}

/** Для тестов и служебных сценариев (миграция/откат). */
export function clearSettingsCache(): void {
  invalidateSettingsCache();
}

export async function getSettings(
  chatId: AsbChatId,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<AsbSettings> {
  const id = String(chatId);
  const ttlMs = settingsCacheTtlMs();
  if (!fresh && ttlMs > 0) {
    const cached = settingsCache.get(id);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }
  const epoch = settingsEpoch.get(id) ?? 0;
  const raw = await getJSON<Record<string, unknown>>(`chat:settings:${id}`, null);
  let value: AsbSettings;
  if (raw && typeof raw === 'object') {
    value = sanitizeSettings(raw);
  } else {
    let legacy = false;
    try {
      const info = await getChatInfo(chatId);
      const addedAt = Number(info?.addedAt) || 0;
      legacy = Boolean(info && addedAt > 0 && addedAt < I18N_ROLLOUT_AT);
    } catch {
      legacy = false;
    }
    value = sanitizeSettings(legacy ? { __legacy: true } : {});
  }
  if (ttlMs > 0 && (settingsEpoch.get(id) ?? 0) === epoch) {
    settingsCache.set(id, { value, expiresAt: Date.now() + ttlMs });
  }
  return value;
}

export async function saveSettings(chatId: AsbChatId, patch: unknown): Promise<AsbSettings> {
  return withLock(`lock:settings:${String(chatId)}`, async () => {
    // Всегда читаем актуальное значение под локом, чтобы не затереть чужие изменения из TTL-кэша.
    const current = await getSettings(chatId, { fresh: true });
    const next = mergeSettings(current, patch);
    await setJSON(`chat:settings:${chatId}`, next);
    invalidateSettingsCache(chatId);
    const ttlMs = settingsCacheTtlMs();
    if (ttlMs > 0) settingsCache.set(String(chatId), { value: next, expiresAt: Date.now() + ttlMs });
    return next;
  });
}
