import { sanitizeSettings } from './sanitize-settings.ts';
import { swapDefaultTemplates } from './templates.ts';
import { normalizeLocale } from '../i18n/core.ts';
import type { Settings } from './schema.ts';

const SCALAR_KEYS = ['enabled', 'exemptAdmins', 'deleteSpam', 'silentMode', 'logChannelId', 'trustedUsers'] as const;
const SECTION_KEYS = [
  'links',
  'stopWords',
  'flood',
  'duplicates',
  'caps',
  'emoji',
  'forwards',
  'spamDb',
  'sandbox',
  'captcha',
  'welcome',
  'botCleanup',
  'warnings',
  'rules',
] as const;

/** Объединяет текущие настройки с патчем и нормализует результат через Valibot-схему. */
export function mergeSettings(current: unknown, patch: unknown): Settings {
  const base = sanitizeSettings(current || {});
  if (!patch || typeof patch !== 'object') return base;
  const patchRecord = patch as Record<string, unknown>;
  const merged: Settings = { ...base };
  const mutable = merged as unknown as Record<string, unknown>;
  const baseRecord = base as unknown as Record<string, unknown>;

  for (const key of SCALAR_KEYS) {
    if (key in patchRecord) mutable[key] = patchRecord[key];
  }
  const requestedLanguage = normalizeLocale(patchRecord.language);
  if (requestedLanguage) merged.language = requestedLanguage;

  for (const key of SECTION_KEYS) {
    if (patchRecord[key] && typeof patchRecord[key] === 'object') {
      mutable[key] = { ...(baseRecord[key] as Record<string, unknown>), ...(patchRecord[key] as Record<string, unknown>) };
    }
  }
  const nextLanguage = normalizeLocale(patchRecord.language);
  if (nextLanguage && nextLanguage !== base.language) {
    merged.language = nextLanguage;
    return sanitizeSettings(swapDefaultTemplates(merged, nextLanguage));
  }
  return sanitizeSettings(merged);
}
