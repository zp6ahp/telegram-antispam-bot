import { computeNextRun, isValidTimeZone } from './time.js';

const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'];

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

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
