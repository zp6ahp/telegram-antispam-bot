import { sanitizeSettings } from './sanitize-settings.js';
import { swapDefaultTemplates } from './templates.js';
import { normalizeLocale } from '../i18n/core.js';

export function mergeSettings(/** @type {any} */ current, /** @type {any} */ patch) {
  const base = sanitizeSettings(current || {});
  if (!patch || typeof patch !== 'object') return base;
  /** @type {Record<string, any>} */
  const merged = { ...base };
  const scalarKeys = ['enabled', 'exemptAdmins', 'deleteSpam', 'silentMode', 'logChannelId', 'trustedUsers'];
  for (const key of scalarKeys) {
    if (key in patch) merged[key] = patch[key];
  }
  const requestedLanguage = normalizeLocale(patch.language);
  if (requestedLanguage) merged.language = requestedLanguage;
  const sectionKeys = [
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
  ];
  for (const key of sectionKeys) {
    if (patch[key] && typeof patch[key] === 'object') {
      merged[key] = { .../** @type {Record<string, any>} */ (base)[key], ...patch[key] };
    }
  }
  const nextLanguage = normalizeLocale(patch.language);
  if (nextLanguage && nextLanguage !== base.language) {
    merged.language = nextLanguage;
    return sanitizeSettings(swapDefaultTemplates(merged, nextLanguage));
  }
  return sanitizeSettings(merged);
}
