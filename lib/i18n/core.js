export const LOCALES = ['en', 'ru', 'es'];

export function normalizeLocale(/** @type {any} */ value) {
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

export function resolveLocale(/** @type {any} */ value) {
  return normalizeLocale(value) || DEFAULT_LOCALE;
}

/** Локаль Telegram по language_code (для личных чатов). */
export function resolveTelegramLocale(/** @type {any} */ languageCode) {
  return normalizeLocale(languageCode) || DEFAULT_LOCALE;
}

/** Локаль запроса: cookie asb_locale → x-asb-locale → Accept-Language → en. */
export function resolveRequestLocale(/** @type {any} */ req) {
  try {
    const direct = req?.cookies?.get?.('asb_locale')?.value;
    if (normalizeLocale(direct)) return normalizeLocale(direct);
  } catch {
    /* ignore */
  }
  const header = (/** @type {any} */ name) => {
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

function interpolate(/** @type {any} */ text, /** @type {any} */ vars) {
  if (!vars) return text;
  return String(text).replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
  );
}

/** Создаёт набор функций перевода для объединённого словаря. */
export function createI18n(/** @type {any} */ messages) {
  /** @param {any} key @returns {boolean} */
  const hasMessage = (key) => Object.prototype.hasOwnProperty.call(messages, key);
  const messageKeys = () => Object.keys(messages);
  /**
   * @param {any} locale
   * @param {string} key
   * @param {Record<string, any>} [vars]
   * @returns {string}
   */
  const t = (locale, key, vars) => {
    const loc = resolveLocale(locale);
    const entry = messages[key];
    if (!entry) return interpolate(key, vars);
    const text = entry[loc] ?? entry.en ?? key;
    return interpolate(text, vars);
  };
  /** @param {any} locale @returns {(key: string, vars?: Record<string, any>) => string} */
  const createT = (locale) => {
    const loc = resolveLocale(locale);
    return (key, vars) => t(loc, key, vars);
  };
  return { hasMessage, messageKeys, t, createT };
}
