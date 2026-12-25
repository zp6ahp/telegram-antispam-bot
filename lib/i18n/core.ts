export const LOCALES = ['en', 'ru', 'es'] as const;

export type Locale = (typeof LOCALES)[number];

export function normalizeLocale(value: unknown): Locale | '' {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'ru' || raw.startsWith('ru-') || raw.startsWith('ru_')) return 'ru';
  if (raw === 'es' || raw.startsWith('es-') || raw.startsWith('es_')) return 'es';
  if (raw === 'en' || raw.startsWith('en-') || raw.startsWith('en_')) return 'en';
  return '';
}

const ENV_DEFAULT_LOCALE: Locale | '' =
  typeof process !== 'undefined' && process.env?.ASB_DEFAULT_LOCALE
    ? normalizeLocale(process.env.ASB_DEFAULT_LOCALE)
    : '';
export const DEFAULT_LOCALE: string = ENV_DEFAULT_LOCALE || 'en';

export function resolveLocale(value: unknown): Locale {
  return normalizeLocale(value) || (DEFAULT_LOCALE as Locale);
}

/** Локаль Telegram по language_code (для личных чатов). */
export function resolveTelegramLocale(languageCode: unknown): Locale {
  return normalizeLocale(languageCode) || (DEFAULT_LOCALE as Locale);
}

export interface LocaleRequestLike {
  cookies?: { get?(name: string): { value?: string } | undefined };
  headers?: { get?(name: string): string | null };
}

/** Локаль запроса: cookie asb_locale → x-asb-locale → Accept-Language → en. */
export function resolveRequestLocale(req: LocaleRequestLike | null | undefined): Locale {
  try {
    const direct = req?.cookies?.get?.('asb_locale')?.value;
    const directLocale = normalizeLocale(direct);
    if (directLocale) return directLocale;
  } catch {
    /* ignore */
  }
  const header = (name: string): string => {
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
  return DEFAULT_LOCALE as Locale;
}

function interpolate(text: string, vars?: Record<string, unknown>): string {
  if (!vars) return text;
  return String(text).replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
  );
}

export type MessagesDictionary = Record<string, Record<string, string> | undefined>;

export interface I18nApi {
  hasMessage(key: string): boolean;
  messageKeys(): string[];
  t(locale: unknown, key: string, vars?: Record<string, unknown>): string;
  createT(locale: unknown): (key: string, vars?: Record<string, unknown>) => string;
}

/** Создаёт набор функций перевода для объединённого словаря. */
export function createI18n(messages: MessagesDictionary): I18nApi {
  const hasMessage = (key: string): boolean => Object.prototype.hasOwnProperty.call(messages, key);
  const messageKeys = (): string[] => Object.keys(messages);
  const t = (locale: unknown, key: string, vars?: Record<string, unknown>): string => {
    const loc = resolveLocale(locale);
    const entry = messages[key];
    if (!entry) return interpolate(key, vars);
    const text = entry[loc] ?? entry.en ?? key;
    return interpolate(text, vars);
  };
  const createT = (locale: unknown): ((key: string, vars?: Record<string, unknown>) => string) => {
    const loc = resolveLocale(locale);
    return (key, vars) => t(loc, key, vars);
  };
  return { hasMessage, messageKeys, t, createT };
}
