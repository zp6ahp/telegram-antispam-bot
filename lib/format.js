import { t, DEFAULT_LOCALE } from './i18n/client.js';

export function escapeHtml(/** @type {any} */ value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function fullName(/** @type {any} */ user, locale = DEFAULT_LOCALE) {
  if (!user) return t(locale, 'common.user');
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  return name || user.username || `ID ${user.id}`;
}

export function mention(/** @type {any} */ user, locale = DEFAULT_LOCALE) {
  if (!user) return t(locale, 'common.user');
  const id = Number(user.id);
  const name = escapeHtml(fullName(user, locale));
  if (!Number.isFinite(id) || id <= 0) return `<b>${name}</b>`;
  return `<a href="tg://user?id=${id}">${name}</a>`;
}

export function truncate(/** @type {any} */ text, max = 300) {
  const s = String(text ?? '');
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

/**
 * Парсит длительность вида "10", "10m", "2h", "1d", "1w", "30s".
 * Возвращает миллисекунды или null.
 */
export function parseDuration(/** @type {any} */ input) {
  if (input === null || input === undefined) return null;
  const m = String(input)
    .trim()
    .toLowerCase()
    .match(/^(\d+)\s*(s|sec|сек|с|m|min|мин|м|h|hour|ч|час|d|day|д|дн|день|дня|w|week|н|нед|неделя)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2] || 'm';
  let ms;
  if (['s', 'sec', 'сек', 'с'].includes(unit)) ms = n * 1000;
  else if (['h', 'hour', 'ч', 'час'].includes(unit)) ms = n * 3600 * 1000;
  else if (['d', 'day', 'д', 'дн', 'день', 'дня'].includes(unit)) ms = n * 86400 * 1000;
  else if (['w', 'week', 'н', 'нед', 'неделя'].includes(unit)) ms = n * 7 * 86400 * 1000;
  else ms = n * 60 * 1000;
  // Telegram считает мут короче 30 секунд бессрочным
  if (ms < 30000) ms = 60000;
  return ms;
}

export function formatDuration(/** @type {any} */ ms, locale = DEFAULT_LOCALE) {
  let total = Math.max(0, Math.round(Number(ms || 0) / 1000));
  if (total === 0) return t(locale, 'time.zeroSec');
  const days = Math.floor(total / 86400);
  total -= days * 86400;
  const hours = Math.floor(total / 3600);
  total -= hours * 3600;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  const parts = [];
  if (days) parts.push(`${days} ${t(locale, 'unit.day')}`);
  if (hours) parts.push(`${hours} ${t(locale, 'unit.hour')}`);
  if (minutes) parts.push(`${minutes} ${t(locale, 'unit.min')}`);
  if (seconds && !days && !hours) parts.push(`${seconds} ${t(locale, 'unit.sec')}`);
  return parts.join(' ');
}

/** @type {Record<string, string>} */
const INTL_LOCALES = { en: 'en-US', ru: 'ru-RU', es: 'es-ES' };

export function formatDateTime(/** @type {any} */ ts, { year = false, seconds = false, fallback = '', locale = DEFAULT_LOCALE } = {}) {
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return fallback;
    return d.toLocaleString(INTL_LOCALES[locale] || INTL_LOCALES.en, {
      day: '2-digit',
      month: '2-digit',
      ...(year ? { year: 'numeric' } : {}),
      hour: '2-digit',
      minute: '2-digit',
      ...(seconds ? { second: '2-digit' } : {}),
    });
  } catch {
    return fallback;
  }
}

export function listText(/** @type {any} */ v) {
  return Array.isArray(v) ? v.join('\n') : String(v ?? '');
}
