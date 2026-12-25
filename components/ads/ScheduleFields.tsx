'use client';
import type { AsbAdDraft, AsbSetDraftField } from '@/types/ui.ts';

import { Field, Select, NumberInput } from '../ui';
import { getWeekdays, getScheduleOptions } from './adsFormat';
import { useI18n } from '../i18n/I18nProvider';

/** Поля расписания рекламного поста (тип, дата/время, интервал). */
export interface ScheduleFieldsProps {
  draft: AsbAdDraft;
  setDraftField: AsbSetDraftField;
}

export default function ScheduleFields({ draft, setDraftField }: ScheduleFieldsProps) {
  const { t, locale } = useI18n();
  const scheduleOptions = getScheduleOptions(locale);
  return (
    <>
      <Field label={t('ads.schedule.type.label')}>
        <Select
          value={draft.schedType}
          onChange={(v) => setDraftField('schedType', v)}
          options={scheduleOptions}
        />
      </Field>
      {draft.schedType === 'once' && (
        <Field
          label={t('ads.schedule.dateTime.label')}
          hint={t('ads.schedule.dateTime.hint', { tz: draft.timezone })}
        >
          <input
            className="input"
            type="datetime-local"
            value={draft.schedRunAtLocal}
            onChange={(e) => setDraftField('schedRunAtLocal', e.target.value)}
          />
        </Field>
      )}
      {(draft.schedType === 'daily' || draft.schedType === 'weekly') && (
        <Field
          label={t('ads.schedule.time.label')}
          hint={t('ads.schedule.time.hint', { tz: draft.timezone })}
        >
          <input
            className="input"
            type="time"
            value={draft.schedTime}
            onChange={(e) => setDraftField('schedTime', e.target.value)}
          />
        </Field>
      )}
      {draft.schedType === 'interval' && (
        <Field label={t('ads.schedule.interval.label')} hint={t('ads.schedule.interval.hint')}>
          <NumberInput
            value={draft.schedInterval}
            min={1}
            max={168}
            suffix={t('unit.hour')}
            onChange={(v) => setDraftField('schedInterval', v)}
          />
        </Field>
      )}
    </>
  );
}

/** Выбор дней недели для weekly-расписания. */
export function ScheduleDaysField({ draft, setDraftField }: ScheduleFieldsProps) {
  const { t, locale } = useI18n();
  if (draft.schedType !== 'weekly') return null;
  const weekdays = getWeekdays(locale);
  const toggleDay = (day: number) => {
    setDraftField(
      'schedDays',
      draft.schedDays.includes(day)
        ? draft.schedDays.filter((d) => d !== day)
        : [...draft.schedDays, day].sort((a, b) => a - b)
    );
  };
  return (
    <Field label={t('ads.schedule.days.label')}>
      <div className="day-picker">
        {weekdays.map((d) => (
          <button
            key={d.v}
            type="button"
            className={`day-btn ${draft.schedDays.includes(d.v) ? 'active' : ''}`}
            onClick={() => toggleDay(d.v)}
          >
            {d.l}
          </button>
        ))}
      </div>
    </Field>
  );
}
