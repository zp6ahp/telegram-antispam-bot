import * as v from 'valibot';
import { AdFieldsSchema, SCHEDULE_TYPES, type AdFields, type AdSchedule, type AdScheduleType } from './schema.ts';
import { computeNextRun, isValidTimeZone } from './time.ts';
import { DEFAULT_LOCALE, t } from '../i18n/client.ts';

export interface NormalizeAdResult {
  ok: boolean;
  errorCodes: string[];
  fields: AdFields;
}

/**
 * Нормализует сырые поля поста (trim, дефолты, fallback'и) и валидирует их
 * Valibot-схемой AdFieldsSchema; коды ошибок берутся из сообщений check-правил.
 */
export function normalizeAdInput(input: Record<string, unknown> = {}): NormalizeAdResult {
  const name = String(input.name ?? '').trim().slice(0, 120) || t(DEFAULT_LOCALE, 'common.unnamed');
  const text = String(input.text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();

  const photoUrl = String(input.photoUrl ?? '').trim();
  const buttonText = String(input.buttonText ?? '').trim();
  const buttonUrl = String(input.buttonUrl ?? '').trim();

  const src = input.schedule && typeof input.schedule === 'object' ? (input.schedule as Record<string, unknown>) : {};
  const type = (typeof src.type === 'string' && (SCHEDULE_TYPES as readonly string[]).includes(src.type)
    ? src.type
    : 'daily') as AdScheduleType;
  const timezone = typeof src.timezone === 'string' && isValidTimeZone(src.timezone) ? src.timezone : 'UTC';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.time || '')) ? String(src.time) : '12:00';

  let runAt = 0;
  let intervalHours = 24;
  let days: number[] = [];

  if (type === 'once') {
    runAt = Math.round(Number(src.runAt) || 0);
  }
  if (type === 'weekly') {
    days = Array.isArray(src.days)
      ? [...new Set((src.days as unknown[]).map(Number).filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b)
      : [];
  }
  if (type === 'interval') {
    intervalHours = Math.round(Number(src.intervalHours) || 24);
  }

  const deleteAfterMinutes = Math.max(
    0,
    Math.min(10080, Math.round(Number(input.deleteAfterMinutes) || 0))
  );

  const schedule: AdSchedule = { type, time, days, intervalHours, timezone, runAt };
  const candidate: AdFields = {
    name,
    text,
    photoUrl,
    buttonText,
    buttonUrl,
    pin: Boolean(input.pin),
    disableNotification: Boolean(input.disableNotification),
    deleteAfterMinutes,
    enabled: input.enabled !== false,
    schedule,
  };

  const parsed = v.safeParse(AdFieldsSchema, candidate);
  if (parsed.success) {
    return { ok: true, errorCodes: [], fields: parsed.output };
  }
  const errorCodes = [
    ...new Set(
      parsed.issues
        .map((issue) => issue.message)
        .filter((message): message is string => typeof message === 'string' && message.startsWith('api.'))
    ),
  ];
  return { ok: false, errorCodes, fields: candidate };
}

export function initialNextRun(fields: AdFields, now = Date.now()): number {
  if (!fields.enabled) return 0;
  if (fields.schedule.type === 'once') return fields.schedule.runAt;
  return computeNextRun(fields.schedule, now);
}
