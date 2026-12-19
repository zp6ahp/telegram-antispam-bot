export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function fullName(user) {
  if (!user) return 'Пользователь';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  return name || user.username || `ID ${user.id}`;
}

export function mention(user) {
  if (!user) return 'Пользователь';
  const id = Number(user.id);
  const name = escapeHtml(fullName(user));
  if (!Number.isFinite(id) || id <= 0) return `<b>${name}</b>`;
  return `<a href="tg://user?id=${id}">${name}</a>`;
}

export function truncate(text, max = 300) {
  const s = String(text ?? '');
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

/**
 * Парсит длительность вида "10", "10m", "2h", "1d", "1w", "30s".
 * Возвращает миллисекунды или null.
 */
export function parseDuration(input) {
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

export function formatDuration(ms) {
  let total = Math.max(0, Math.round(Number(ms || 0) / 1000));
  if (total === 0) return '0 сек';
  const days = Math.floor(total / 86400);
  total -= days * 86400;
  const hours = Math.floor(total / 3600);
  total -= hours * 3600;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  const parts = [];
  if (days) parts.push(`${days} дн`);
  if (hours) parts.push(`${hours} ч`);
  if (minutes) parts.push(`${minutes} мин`);
  if (seconds && !days && !hours) parts.push(`${seconds} сек`);
  return parts.join(' ');
}

export function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function todayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Безопасное сравнение строк за постоянное время (без утечки длины). */
export function timingSafeEqualStr(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  let diff = sa.length ^ sb.length;
  const len = Math.max(sa.length, sb.length);
  for (let i = 0; i < len; i++) {
    diff |= sa.charCodeAt(i % (sa.length || 1)) ^ sb.charCodeAt(i % (sb.length || 1));
  }
  return diff === 0 && sa.length === sb.length;
}
