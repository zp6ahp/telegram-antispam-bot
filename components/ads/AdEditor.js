'use client';

import { Field, TextInput, Select, NumberInput, Toggle } from '../ui';
import { WEEKDAYS, SCHEDULE_OPTIONS } from './adsFormat';
import FormattedTextEditor from './FormattedTextEditor';

export default function AdEditor({ draft, setDraftField, saving, onSave, onCancel, onError }) {
  const toggleDay = (day) => {
    setDraftField(
      'schedDays',
      draft.schedDays.includes(day)
        ? draft.schedDays.filter((d) => d !== day)
        : [...draft.schedDays, day].sort((a, b) => a - b)
    );
  };

  return (
    <div className="ad-editor">
      <div className="ad-editor-head">
        <h3>{draft.id ? 'Редактирование поста' : 'Новый рекламный пост'}</h3>
      </div>
      <div className="form-grid">
        <Field label="Название (для панели)">
          <TextInput
            value={draft.name}
            onChange={(v) => setDraftField('name', v)}
            placeholder="Например: Анонс вебинара"
          />
        </Field>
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
      </div>

      {draft.schedType === 'weekly' && (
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
      )}

      <FormattedTextEditor value={draft.text} onChange={(v) => setDraftField('text', v)} onError={onError} />

      <div className="form-grid">
        <Field label="Ссылка на фото (URL, необязательно)" hint="Прямая ссылка на картинку https://…">
          <TextInput
            value={draft.photoUrl}
            onChange={(v) => setDraftField('photoUrl', v)}
            placeholder="https://example.com/banner.jpg"
            mono
          />
        </Field>
        <Field label="Автоудаление через" hint="0 — не удалять; минимум 1 минута">
          <NumberInput
            value={draft.deleteAfterMinutes}
            min={0}
            max={10080}
            suffix="мин"
            onChange={(v) => setDraftField('deleteAfterMinutes', v)}
          />
        </Field>
        <Field label="Текст кнопки (необязательно)" hint="Нужен вместе со ссылкой; до 64 символов">
          <TextInput
            value={draft.buttonText}
            onChange={(v) => setDraftField('buttonText', v)}
            placeholder="Открыть сайт"
          />
        </Field>
        <Field label="Ссылка кнопки (URL)">
          <TextInput
            value={draft.buttonUrl}
            onChange={(v) => setDraftField('buttonUrl', v)}
            placeholder="https://example.com"
            mono
          />
        </Field>
      </div>

      <div className="stack-sm">
        <Toggle
          label="Закрепить сообщение"
          hint="После отправки пост будет закреплён в чате (боту нужно право «Закреплять сообщения»)"
          checked={draft.pin}
          onChange={(v) => setDraftField('pin', v)}
        />
        <Toggle
          label="Отправить без звука"
          hint="Участники не получат звуковое уведомление"
          checked={draft.disableNotification}
          onChange={(v) => setDraftField('disableNotification', v)}
        />
        <Toggle
          label="Расписание активно"
          hint="Выключите, чтобы сохранить пост на паузе"
          checked={draft.enabled}
          onChange={(v) => setDraftField('enabled', v)}
        />
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Сохранение…' : draft.id ? 'Сохранить пост' : 'Создать пост'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setDraft(null)}
          disabled={saving}
        >
          Отмена
        </button>
      </div>
    </div>
  );
}
