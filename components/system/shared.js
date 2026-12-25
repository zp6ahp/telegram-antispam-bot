import { formatDateTime as formatDateTimeBase } from '@/lib/format';
import { hasMessage, t, DEFAULT_LOCALE } from '@/lib/i18n/client';

export function sourceLabel(/** @type {any} */ source, locale = DEFAULT_LOCALE) {
  const key = `system.source.${source}`;
  return hasMessage(key) ? t(locale, key) : t(locale, 'system.source.none');
}

export function formatDateTime(/** @type {any} */ ts, locale = DEFAULT_LOCALE) {
  return formatDateTimeBase(ts, { year: true, locale });
}

export function formatAgo(/** @type {any} */ ms, locale = DEFAULT_LOCALE) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (s < 5) return t(locale, 'time.now');
  if (s < 60) return t(locale, 'time.secAgo', { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return t(locale, 'time.minAgo', { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t(locale, 'time.hMinAgo', { h, m: m % 60 });
  const d = Math.floor(h / 24);
  return t(locale, 'time.dayAgo', { n: d });
}
