import * as v from 'valibot';
import { DEFAULT_LOCALE, normalizeLocale } from '../i18n/client.ts';
import { createSettingsSchema, type Settings } from './schema.ts';

/**
 * Валидирует и нормализует настройки чата из внешнего JSON (Redis/API).
 * Старые настройки без поля language считаются русскими (сохранение поведения),
 * новые чаты и пустые настройки — английские по умолчанию.
 */
export function sanitizeSettings(raw: unknown = {}): Settings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const rawHasKeys = Boolean(src && Object.keys(src).length > 0);
  const language = normalizeLocale(src?.language) || (rawHasKeys ? 'ru' : DEFAULT_LOCALE);
  return v.parse(createSettingsSchema(language), raw);
}
