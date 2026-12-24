import { computeNextRun, isValidTimeZone } from './time.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'];

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeAdInput(input = {}, locale = DEFAULT_LOCALE) {
  const errors = [];
  const name = String(input.name ?? '').trim().slice(0, 120) || t(locale, 'common.unnamed');
  const text = String(input.text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) errors.push(t(locale, 'api.ads.textRequired'));
  if (text.length > 4096) errors.push(t(locale, 'api.ads.textTooLong'));

  const photoUrl = String(input.photoUrl ?? '').trim();
  if (photoUrl && !isHttpUrl(photoUrl)) errors.push(t(locale, 'api.ads.photoInvalid'));
  if (photoUrl && text.length > 1024) errors.push(t(locale, 'api.ads.captionTooLong'));

  const buttonText = String(input.buttonText ?? '').trim();
  const buttonUrl = String(input.buttonUrl ?? '').trim();
  if (buttonText && !buttonUrl) errors.push(t(locale, 'api.ads.buttonUrlRequired'));
  if (buttonUrl && !buttonText) errors.push(t(locale, 'api.ads.buttonTextRequired'));
  if (buttonText.length > 64) errors.push(t(locale, 'api.ads.buttonTextTooLong'));
  if (buttonUrl && !isHttpUrl(buttonUrl)) errors.push(t(locale, 'api.ads.buttonUrlInvalid'));

  const src = input.schedule && typeof input.schedule === 'object' ? input.schedule : {};
  const type = SCHEDULE_TYPES.includes(src.type) ? src.type : 'daily';
  const timezone = isValidTimeZone(src.timezone) ? src.timezone : 'UTC';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.time || '')) ? String(src.time) : '12:00';

  let runAt = 0;
  let intervalHours = 24;
  let days = [];

  if (type === 'once') {
    runAt = Math.round(Number(src.runAt) || 0);
    if (!runAt || runAt < 0) errors.push(t(locale, 'api.ads.dateRequired'));
  }
  if (type === 'weekly') {
    days = Array.isArray(src.days)
      ? [...new Set(src.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort()
      : [];
    if (!days.length) errors.push(t(locale, 'api.ads.dayRequired'));
  }
  if (type === 'interval') {
    intervalHours = Math.round(Number(src.intervalHours) || 24);
    if (intervalHours < 1 || intervalHours > 168) errors.push(t(locale, 'api.ads.intervalInvalid'));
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
