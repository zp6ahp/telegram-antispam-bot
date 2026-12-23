'use client';

import { Field, Select, NumberInput } from '../ui';
import { WEEKDAYS, SCHEDULE_OPTIONS } from './adsFormat';

/** Поля расписания рекламного поста (тип, дата/время, интервал). */
export default function ScheduleFields({ draft, setDraftField }) {
  return (
    <>
      <Field label="Тип расписания">
        <Select
          value={draft.schedType}
          onChange={(v) => setDraftField('schedType', v)}
          options={SCHEDULE_OPTIONS}
        />
      </Field>
      {draft.schedType === 'once' && (
        <Field label="Дата и время отправки" hint={`По вашему времени (${draft.timezone})`}>
          <input
            className="input"
            type="datetime-local"
            value={draft.schedRunAtLocal}
            onChange={(e) => setDraftField('schedRunAtLocal', e.target.value)}
          />
        </Field>
      )}
      {(draft.schedType === 'daily' || draft.schedType === 'weekly') && (
        <Field label="Время отправки" hint={`Часовой пояс: ${draft.timezone}`}>
          <input
            className="input"
            type="time"
            value={draft.schedTime}
            onChange={(e) => setDraftField('schedTime', e.target.value)}
          />
        </Field>
      )}
      {draft.schedType === 'interval' && (
        <Field label="Интервал между отправками" hint="От 1 до 168 часов; отсчёт от момента сохранения">
          <NumberInput
            value={draft.schedInterval}
            min={1}
            max={168}
            suffix="ч."
            onChange={(v) => setDraftField('schedInterval', v)}
          />
        </Field>
      )}
    </>
  );
}

/** Выбор дней недели для weekly-расписания. */
export function ScheduleDaysField({ draft, setDraftField }) {
  if (draft.schedType !== 'weekly') return null;
  const toggleDay = (day) => {
    setDraftField(
      'schedDays',
      draft.schedDays.includes(day)
        ? draft.schedDays.filter((d) => d !== day)
        : [...draft.schedDays, day].sort((a, b) => a - b)
    );
  };
  return (
    <Field label="Дни недели">
      <div className="day-picker">
        {WEEKDAYS.map((d) => (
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
