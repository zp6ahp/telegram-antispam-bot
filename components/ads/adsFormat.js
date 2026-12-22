import { formatDateTime as formatDateTimeBase } from '../../lib/format.js';

export { localTimezone, toLocalDateTimeInput, makeDraft, adToPayload, draftToPayload } from './adsSerialize.js';

export const WEEKDAYS = [
  { v: 1, l: 'Пн' },
  { v: 2, l: 'Вт' },
  { v: 3, l: 'Ср' },
  { v: 4, l: 'Чт' },
  { v: 5, l: 'Пт' },
  { v: 6, l: 'Сб' },
  { v: 7, l: 'Вс' },
];

export const SCHEDULE_OPTIONS = [
  { value: 'once', label: 'Разово (дата и время)' },
  { value: 'daily', label: 'Ежедневно' },
  { value: 'weekly', label: 'По дням недели' },
  { value: 'interval', label: 'Каждые N часов' },
];

export function formatDateTime(ts) {
  if (!ts) return '—';
  return formatDateTimeBase(ts, { year: true, fallback: '—' });
}

export function describeSchedule(schedule) {
  if (!schedule) return 'Расписание не задано';
  if (schedule.type === 'once') return `Разово: ${formatDateTime(schedule.runAt)}`;
  if (schedule.type === 'daily') return `Ежедневно в ${schedule.time} (${schedule.timezone})`;
  if (schedule.type === 'weekly') {
    const days = (schedule.days || [])
      .map((d) => WEEKDAYS.find((w) => w.v === Number(d))?.l)
      .filter(Boolean)
      .join(', ');
    return `По дням: ${days || '—'} в ${schedule.time} (${schedule.timezone})`;
  }
  if (schedule.type === 'interval') return `Каждые ${schedule.intervalHours} ч.`;
  return 'Расписание не задано';
}

export function adStatus(ad) {
  if (ad.lastError) return { label: 'Ошибка', tone: 'danger' };
  if (!ad.enabled) {
    if (ad.schedule?.type === 'once' && Number(ad.sentCount) > 0) return { label: 'Отправлен', tone: 'ok' };
    return { label: 'Пауза', tone: 'muted' };
  }
  return { label: 'Активен', tone: 'ok' };
}
