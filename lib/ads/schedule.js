const WEEKDAY_TO_ISO = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'];

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function tzParts(ts, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = {};
  for (const p of fmt.formatToParts(new Date(ts))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAY_TO_ISO[parts.weekday] || 1,
  };
}

/** UTC-время, соответствующее локальным дате/времени в часовом поясе timeZone. */
function zonedToUtc(y, m, d, hh, mm, timeZone) {
  const target = Date.UTC(y, m - 1, d, hh, mm, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = asUtc - guess;
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

function parseTime(value) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!m) return [12, 0];
  return [Number(m[1]), Number(m[2])];
}

function nextDaily(schedule, fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add < 4; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 86400000;
}

function nextWeekly(schedule, fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const days = Array.isArray(schedule.days) ? schedule.days : [];
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add <= 8; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const iso = base.getUTCDay() || 7;
    if (!days.includes(iso)) continue;
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 7 * 86400000;
}

/** Следующий момент запуска расписания строго после fromTs. */
export function computeNextRun(schedule, fromTs = Date.now()) {
  const s = schedule || {};
  if (s.type === 'once') return Math.max(0, Number(s.runAt) || 0);
  if (s.type === 'interval') {
    const hours = Math.max(1, Math.min(168, Number(s.intervalHours) || 24));
    return fromTs + hours * 3600000;
  }
  if (s.type === 'weekly') return nextWeekly(s, fromTs);
  return nextDaily(s, fromTs);
}

/** Валидация и нормализация полей рекламного поста из формы/API. */
export function normalizeAdInput(input = {}) {
  const errors = [];
  const name = String(input.name ?? '').trim().slice(0, 120) || 'Без названия';
  const text = String(input.text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) errors.push('Текст сообщения обязателен.');
  if (text.length > 4096) errors.push('Текст слишком длинный (максимум 4096 символов).');

  const photoUrl = String(input.photoUrl ?? '').trim();
  if (photoUrl && !isHttpUrl(photoUrl)) errors.push('Ссылка на фото должна начинаться с http:// или https://');
  if (photoUrl && text.length > 1024) errors.push('Для сообщения с фото подпись не длиннее 1024 символов.');

  const buttonText = String(input.buttonText ?? '').trim();
  const buttonUrl = String(input.buttonUrl ?? '').trim();
  if (buttonText && !buttonUrl) errors.push('Укажите ссылку для кнопки.');
  if (buttonUrl && !buttonText) errors.push('Укажите текст кнопки.');
  if (buttonText.length > 64) errors.push('Текст кнопки — максимум 64 символа.');
  if (buttonUrl && !isHttpUrl(buttonUrl)) errors.push('Ссылка кнопки должна начинаться с http:// или https://');

  const src = input.schedule && typeof input.schedule === 'object' ? input.schedule : {};
  const type = SCHEDULE_TYPES.includes(src.type) ? src.type : 'daily';
  const timezone = isValidTimeZone(src.timezone) ? src.timezone : 'UTC';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.time || '')) ? String(src.time) : '12:00';

  let runAt = 0;
  let intervalHours = 24;
  let days = [];

  if (type === 'once') {
    runAt = Math.round(Number(src.runAt) || 0);
    if (!runAt || runAt < 0) errors.push('Укажите дату и время отправки.');
  }
  if (type === 'weekly') {
    days = Array.isArray(src.days)
      ? [...new Set(src.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort()
      : [];
    if (!days.length) errors.push('Выберите хотя бы один день недели.');
  }
  if (type === 'interval') {
    intervalHours = Math.round(Number(src.intervalHours) || 24);
    if (intervalHours < 1 || intervalHours > 168) errors.push('Интервал — от 1 до 168 часов.');
  }

  const deleteAfterMinutes = Math.max(
    0,
    Math.min(10080, Math.round(Number(input.deleteAfterMinutes) || 0))
  );

  return {
    ok: errors.length === 0,
    errors,
    fields: {
      name,
      text,
      photoUrl,
      buttonText,
      buttonUrl,
      pin: Boolean(input.pin),
      disableNotification: Boolean(input.disableNotification),
      deleteAfterMinutes,
      enabled: input.enabled !== false,
      schedule: { type, time, days, intervalHours, timezone, runAt },
    },
  };
}

export function initialNextRun(fields, now = Date.now()) {
  if (!fields.enabled) return 0;
  if (fields.schedule.type === 'once') return fields.schedule.runAt;
  return computeNextRun(fields.schedule, now);
}
