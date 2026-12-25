import { sanitizeSettings } from './sanitize-settings.ts';
import { swapDefaultTemplates } from './templates.ts';
import { normalizeLocale } from '../i18n/core.js';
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
  'warnings',
  'rules',
] as const;

/** Объединяет текущие настройки с патчем и нормализует результат через Valibot-схему. */
export function mergeSettings(
  current: unknown,
  patch: Record<string, unknown> | null | undefined
): Settings {
  const base = sanitizeSettings(current || {});
  if (!patch || typeof patch !== 'object') return base;
  const merged: Settings = { ...base };
  const mutable = merged as unknown as Record<string, unknown>;
  const baseRecord = base as unknown as Record<string, unknown>;

  for (const key of SCALAR_KEYS) {
    if (key in patch) mutable[key] = patch[key];
  }
  const requestedLanguage = normalizeLocale(patch.language);
  if (requestedLanguage) merged.language = requestedLanguage;

  for (const key of SECTION_KEYS) {
    if (patch[key] && typeof patch[key] === 'object') {
      mutable[key] = { ...(baseRecord[key] as Record<string, unknown>), ...(patch[key] as Record<string, unknown>) };
    }
  }
  const nextLanguage = normalizeLocale(patch.language);
  if (nextLanguage && nextLanguage !== base.language) {
    merged.language = nextLanguage;
    return sanitizeSettings(swapDefaultTemplates(merged, nextLanguage));
  }
  return sanitizeSettings(merged);
}
