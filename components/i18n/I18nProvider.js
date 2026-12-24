'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, LOCALES, normalizeLocale, resolveLocale, t as translate } from '@/lib/i18n/client';

const STORAGE_KEY = 'asb_locale';
const COOKIE_NAME = 'asb_locale';
const COOKIE_MAX_AGE = 365 * 24 * 3600;

const I18nContext = createContext({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, vars) => translate(DEFAULT_LOCALE, key, vars),
});

function readStoredLocale() {
  if (typeof window === 'undefined') return '';
  try {
    const fromStorage = normalizeLocale(window.localStorage?.getItem(STORAGE_KEY));
    if (fromStorage) return fromStorage;
  } catch {
    /* ignore */
  }
  try {
    const match = String(document.cookie || '')
      .split(';')
      .map((part) => part.trim().split('='))
      .find(([name]) => name === COOKIE_NAME);
    if (match) return normalizeLocale(decodeURIComponent(match.slice(1).join('=')));
  } catch {
    /* ignore */
  }
  return '';
}

function persistLocale(locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
  try {
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(locale)}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    /* ignore */
  }
}

export function I18nProvider({ children, initialLocale = DEFAULT_LOCALE }) {
  const [locale, setLocaleState] = useState(() => resolveLocale(initialLocale));

  useEffect(() => {
    const stored = readStoredLocale();
    if (stored) setLocaleState(stored);
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next) => {
    const loc = normalizeLocale(next);
    if (!loc || !LOCALES.includes(loc)) return;
    setLocaleState(loc);
    persistLocale(loc);
  }, []);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale, setLocale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export default I18nProvider;
