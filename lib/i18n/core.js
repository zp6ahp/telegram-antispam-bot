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

function interpolate(text, vars) {
  if (!vars) return text;
  return String(text).replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
  );
}

/** Создаёт набор функций перевода для объединённого словаря. */
export function createI18n(messages) {
  const hasMessage = (key) => Object.prototype.hasOwnProperty.call(messages, key);
  const messageKeys = () => Object.keys(messages);
  const t = (locale, key, vars) => {
    const loc = resolveLocale(locale);
    const entry = messages[key];
    if (!entry) return interpolate(key, vars);
    const text = entry[loc] ?? entry.en ?? key;
    return interpolate(text, vars);
  };
  const createT = (locale) => {
    const loc = resolveLocale(locale);
    return (key, vars) => t(loc, key, vars);
  };
  return { hasMessage, messageKeys, t, createT };
}
