// @ts-check
import { computeNextRun, isValidTimeZone } from './time.js';
import { DEFAULT_LOCALE, t } from '../i18n/client.js';

const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'];

/** @param {unknown} value @returns {boolean} */
function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** @param {Record<string, any>} [input] @returns {{ok:boolean, errorCodes:string[], fields:AsbAdFields}} */
export function normalizeAdInput(input = {}) {
  const errorCodes = [];
  const name = String(input.name ?? '').trim().slice(0, 120) || t(DEFAULT_LOCALE, 'common.unnamed');
  const text = String(input.text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) errorCodes.push('api.ads.textRequired');
  if (text.length > 4096) errorCodes.push('api.ads.textTooLong');

  const photoUrl = String(input.photoUrl ?? '').trim();
  if (photoUrl && !isHttpUrl(photoUrl)) errorCodes.push('api.ads.photoInvalid');
  if (photoUrl && text.length > 1024) errorCodes.push('api.ads.captionTooLong');

  const buttonText = String(input.buttonText ?? '').trim();
  const buttonUrl = String(input.buttonUrl ?? '').trim();
  if (buttonText && !buttonUrl) errorCodes.push('api.ads.buttonUrlRequired');
  if (buttonUrl && !buttonText) errorCodes.push('api.ads.buttonTextRequired');
  if (buttonText.length > 64) errorCodes.push('api.ads.buttonTextTooLong');
  if (buttonUrl && !isHttpUrl(buttonUrl)) errorCodes.push('api.ads.buttonUrlInvalid');

  /** @type {Record<string, any>} */
  const src = input.schedule && typeof input.schedule === 'object' ? input.schedule : {};
  const type = /** @type {AsbScheduleType} */ (SCHEDULE_TYPES.includes(src.type) ? src.type : 'daily');
  const timezone = isValidTimeZone(src.timezone) ? src.timezone : 'UTC';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.time || '')) ? String(src.time) : '12:00';

  let runAt = 0;
  let intervalHours = 24;
  /** @type {number[]} */
  let days = [];

  if (type === 'once') {
    runAt = Math.round(Number(src.runAt) || 0);
    if (!runAt || runAt < 0) errorCodes.push('api.ads.dateRequired');
  }
  if (type === 'weekly') {
    days = Array.isArray(src.days)
      ? [...new Set(src.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort()
      : [];
    if (!days.length) errorCodes.push('api.ads.dayRequired');
  }
  if (type === 'interval') {
    intervalHours = Math.round(Number(src.intervalHours) || 24);
    if (intervalHours < 1 || intervalHours > 168) errorCodes.push('api.ads.intervalInvalid');
  }

  const deleteAfterMinutes = Math.max(
    0,
    Math.min(10080, Math.round(Number(input.deleteAfterMinutes) || 0))
  );

  return {
    ok: errorCodes.length === 0,
    errorCodes,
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

/** @param {AsbAdFields} fields @param {number} [now] @returns {number} */
export function initialNextRun(fields, now = Date.now()) {
  if (!fields.enabled) return 0;
  if (fields.schedule.type === 'once') return fields.schedule.runAt;
  return computeNextRun(fields.schedule, now);
}
