import { LOCALES, t } from '../i18n/client.ts';
import type { Settings } from './schema.ts';

export const TEMPLATE_KEYS: Record<string, string> = {
  welcome: 'content.welcome.default',
  rules: 'content.rules.default',
};

/** Является ли текст одним из стандартных шаблонов (на любом языке). */
export function isDefaultTemplate(kind: string, text: unknown): boolean {
  const key = TEMPLATE_KEYS[kind];
  if (!key) return false;
  return LOCALES.some((locale) => t(locale, key) === text);
}

export function localizedTemplate(kind: string, locale: string): string {
  return t(locale, TEMPLATE_KEYS[kind] || '');
}

/**
 * При смене языка чата подставляет переведённые шаблоны правил/приветствия,
 * но не перезаписывает пользовательский текст.
 */
export function swapDefaultTemplates(
  settings: Settings | null | undefined,
  nextLanguage: string
): Settings | null | undefined {
  if (!settings || typeof settings !== 'object') return settings;
  const next = { ...settings };
  if (next.welcome?.text && isDefaultTemplate('welcome', next.welcome.text)) {
    next.welcome = { ...next.welcome, text: localizedTemplate('welcome', nextLanguage) };
  }
  if (next.rules?.text && isDefaultTemplate('rules', next.rules.text)) {
    next.rules = { ...next.rules, text: localizedTemplate('rules', nextLanguage) };
  }
  return next;
}
