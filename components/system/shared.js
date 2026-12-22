export const SOURCE_LABELS = {
  panel: 'сохранён в панели',
  env: 'из переменных окружения',
  webhook: 'секрет вебхука',
  none: 'не задан',
};

export function sourceLabel(source) {
  return SOURCE_LABELS[source] || SOURCE_LABELS.none;
}

export function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatAgo(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (s < 5) return 'только что';
  if (s < 60) return `${s} сек назад`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} мин назад`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ч ${m % 60} мин назад`;
  const d = Math.floor(h / 24);
  return `${d} дн назад`;
}
