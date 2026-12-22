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

export function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toLocalDateTimeInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateTime(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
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

export function makeDraft(ad) {
  return {
    id: ad?.id || '',
    name: ad?.name || '',
    text: ad?.text || '',
    photoUrl: ad?.photoUrl || '',
    buttonText: ad?.buttonText || '',
    buttonUrl: ad?.buttonUrl || '',
    pin: Boolean(ad?.pin),
    disableNotification: Boolean(ad?.disableNotification),
    deleteAfterMinutes: ad?.deleteAfterMinutes || 0,
    enabled: ad ? ad.enabled !== false : true,
    schedType: ad?.schedule?.type || 'daily',
    schedTime: ad?.schedule?.time || '12:00',
    schedDays: ad?.schedule?.days?.length ? ad.schedule.days : [1, 3, 5],
    schedInterval: ad?.schedule?.intervalHours || 24,
    schedRunAtLocal: ad?.schedule?.runAt
      ? toLocalDateTimeInput(ad.schedule.runAt)
      : toLocalDateTimeInput(Date.now() + 3600000),
    timezone: ad?.schedule?.timezone || localTimezone(),
  };
}

export function adToPayload(ad, chatId, overrides = {}) {
  return {
    chatId,
    id: ad.id,
    name: ad.name || '',
    text: ad.text || '',
    photoUrl: ad.photoUrl || '',
    buttonText: ad.buttonText || '',
    buttonUrl: ad.buttonUrl || '',
    pin: Boolean(ad.pin),
    disableNotification: Boolean(ad.disableNotification),
    deleteAfterMinutes: Number(ad.deleteAfterMinutes) || 0,
    enabled: ad.enabled !== false,
    schedule: ad.schedule,
    ...overrides,
  };
}

export function draftToPayload(draft, chatId) {
  const tz = draft.timezone || localTimezone();
  const runAt =
    draft.schedType === 'once' && draft.schedRunAtLocal
      ? new Date(draft.schedRunAtLocal).getTime() || 0
      : 0;
  return {
    chatId,
    ...(draft.id ? { id: draft.id } : {}),
    name: draft.name,
    text: draft.text,
    photoUrl: draft.photoUrl,
    buttonText: draft.buttonText,
    buttonUrl: draft.buttonUrl,
    pin: draft.pin,
    disableNotification: draft.disableNotification,
    deleteAfterMinutes: Number(draft.deleteAfterMinutes) || 0,
    enabled: draft.enabled,
    schedule: {
      type: draft.schedType,
      time: draft.schedTime || '12:00',
      days: draft.schedType === 'weekly' ? draft.schedDays : [],
      intervalHours: Number(draft.schedInterval) || 24,
      timezone: tz,
      runAt,
    },
  };
}
