import type { AsbAd, AsbAdSchedule } from '@/types/domain.ts';
import { formatDateTime as formatDateTimeBase } from '../../lib/format.ts';
import { t, DEFAULT_LOCALE } from '../../lib/i18n/client.ts';

export { localTimezone, toLocalDateTimeInput, makeDraft, adToPayload, draftToPayload } from './adsSerialize.tsx';

const DAY_KEYS = ['days.mon', 'days.tue', 'days.wed', 'days.thu', 'days.fri', 'days.sat', 'days.sun'];

export interface WeekdayOption {
  v: number;
  l: string;
}

export function getWeekdays(locale: string = DEFAULT_LOCALE): WeekdayOption[] {
  return DAY_KEYS.map((key, i) => ({ v: i + 1, l: t(locale, key) }));
}

export const WEEKDAYS = getWeekdays(DEFAULT_LOCALE);

export function getScheduleOptions(locale: string = DEFAULT_LOCALE): { value: string; label: string }[] {
  return [
    { value: 'once', label: t(locale, 'ads.schedule.once') },
    { value: 'daily', label: t(locale, 'ads.schedule.daily') },
    { value: 'weekly', label: t(locale, 'ads.schedule.weekly') },
    { value: 'interval', label: t(locale, 'ads.schedule.interval') },
  ];
}

export const SCHEDULE_OPTIONS = getScheduleOptions(DEFAULT_LOCALE);

export function formatDateTime(ts: number | null | undefined, locale: string = DEFAULT_LOCALE): string {
  if (!ts) return '—';
  return formatDateTimeBase(ts, { year: true, fallback: '—', locale });
}

export function describeSchedule(
  schedule: AsbAdSchedule | null | undefined,
  locale: string = DEFAULT_LOCALE
): string {
  if (!schedule) return t(locale, 'ads.description.none');
  if (schedule.type === 'once') {
    return t(locale, 'ads.description.once', { time: formatDateTime(schedule.runAt, locale) });
  }
  if (schedule.type === 'daily') {
    return t(locale, 'ads.description.daily', { time: schedule.time, tz: schedule.timezone });
  }
  if (schedule.type === 'weekly') {
    const days = (schedule.days || [])
      .map((d) => getWeekdays(locale).find((w) => w.v === Number(d))?.l)
      .filter(Boolean)
      .join(', ');
    return t(locale, 'ads.description.weekly', {
      days: days || '—',
      time: schedule.time,
      tz: schedule.timezone,
    });
  }
  if (schedule.type === 'interval') {
    return t(locale, 'ads.description.interval', { hours: schedule.intervalHours });
  }
  return t(locale, 'ads.description.none');
}

export function adStatus(ad: AsbAd, locale: string = DEFAULT_LOCALE): { label: string; tone: string } {
  if (ad.lastError) return { label: t(locale, 'ads.status.error'), tone: 'danger' };
  if (!ad.enabled) {
    if (ad.schedule?.type === 'once' && Number(ad.sentCount) > 0) {
      return { label: t(locale, 'ads.status.sent'), tone: 'ok' };
    }
    return { label: t(locale, 'ads.status.paused'), tone: 'muted' };
  }
  return { label: t(locale, 'ads.status.active'), tone: 'ok' };
}
