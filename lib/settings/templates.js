import { LOCALES, t } from '../i18n/client.js';

/** @type {Record<string, string>} */
export const TEMPLATE_KEYS = {
  welcome: 'content.welcome.default',
  rules: 'content.rules.default',
};

/** Является ли текст одним из стандартных шаблонов (на любом языке). */
export function isDefaultTemplate(/** @type {any} */ kind, /** @type {any} */ text) {
  const key = TEMPLATE_KEYS[kind];
  if (!key) return false;
  return LOCALES.some((locale) => t(locale, key) === text);
}

export function localizedTemplate(/** @type {any} */ kind, /** @type {any} */ locale) {
  return t(locale, TEMPLATE_KEYS[kind] || '');
}

/**
 * При смене языка чата подставляет переведённые шаблоны правил/приветствия,
 * но не перезаписывает пользовательский текст.
 */
export function swapDefaultTemplates(/** @type {any} */ settings, /** @type {any} */ nextLanguage) {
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
