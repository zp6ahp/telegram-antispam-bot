import common from './messages/common.js';
import panel from './messages/panel.js';
import bot from './messages/bot.js';
import api from './messages/api.js';

const MESSAGES = Object.assign({}, common, panel, bot, api);

export const LOCALES = ['en', 'ru', 'es'];

export function normalizeLocale(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'ru' || raw.startsWith('ru-') || raw.startsWith('ru_')) return 'ru';
  if (raw === 'es' || raw.startsWith('es-') || raw.startsWith('es_')) return 'es';
  if (raw === 'en' || raw.startsWith('en-') || raw.startsWith('en_')) return 'en';
  return '';
}

const ENV_DEFAULT_LOCALE =
  typeof process !== 'undefined' && process.env?.ASB_DEFAULT_LOCALE
    ? normalizeLocale(process.env.ASB_DEFAULT_LOCALE)
    : '';
export const DEFAULT_LOCALE = ENV_DEFAULT_LOCALE || 'en';

export function resolveLocale(value) {
  return normalizeLocale(value) || DEFAULT_LOCALE;
}

export function hasMessage(key) {
  return Object.prototype.hasOwnProperty.call(MESSAGES, key);
}

export function messageKeys() {
  return Object.keys(MESSAGES);
}

function interpolate(text, vars) {
  if (!vars) return text;
  return String(text).replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
  );
}

/**
 * Переводит ключ для указанной локали. Неизвестный ключ возвращается как есть,
 * отсутствующий перевод — английский вариант, затем русский ключ.
 */
export function t(locale, key, vars) {
  const loc = resolveLocale(locale);
  const entry = MESSAGES[key];
  if (!entry) return interpolate(key, vars);
  const text = entry[loc] ?? entry.en ?? key;
  return interpolate(text, vars);
}

export function createT(locale) {
  const loc = resolveLocale(locale);
  return (key, vars) => t(loc, key, vars);
}

/** Локаль Telegram по language_code (для личных чатов). */
export function resolveTelegramLocale(languageCode) {
  return normalizeLocale(languageCode) || DEFAULT_LOCALE;
}

/** Локаль запроса: cookie asb_locale → x-asb-locale → Accept-Language → en. */
export function resolveRequestLocale(req) {
  try {
    const direct = req?.cookies?.get?.('asb_locale')?.value;
    if (normalizeLocale(direct)) return normalizeLocale(direct);
  } catch {
    /* ignore */
  }
  const header = (name) => {
    try {
      return req?.headers?.get?.(name) || '';
    } catch {
      return '';
    }
  };
  const explicit = normalizeLocale(header('x-asb-locale'));
  if (explicit) return explicit;

  const cookieHeader = header('cookie');
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const [rawName, ...rest] = part.trim().split('=');
      if (rawName === 'asb_locale') {
        const fromCookie = normalizeLocale(decodeURIComponent(rest.join('=')));
        if (fromCookie) return fromCookie;
      }
    }
  }

  const accept = header('accept-language');
  if (accept) {
    for (const part of accept.split(',')) {
      const tag = part.trim().split(';')[0];
      const loc = normalizeLocale(tag);
      if (loc) return loc;
    }
  }
  return DEFAULT_LOCALE;
}
