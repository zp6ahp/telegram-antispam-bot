'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Field, TextInput, TextArea, Select, NumberInput, Toggle } from './ui';

const WEEKDAYS = [
  { v: 1, l: 'Пн' },
  { v: 2, l: 'Вт' },
  { v: 3, l: 'Ср' },
  { v: 4, l: 'Чт' },
  { v: 5, l: 'Пт' },
  { v: 6, l: 'Сб' },
  { v: 7, l: 'Вс' },
];

const SCHEDULE_OPTIONS = [
  { value: 'once', label: 'Разово (дата и время)' },
  { value: 'daily', label: 'Ежедневно' },
  { value: 'weekly', label: 'По дням недели' },
  { value: 'interval', label: 'Каждые N часов' },
];

function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toLocalDateTimeInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateTime(ts) {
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

function describeSchedule(schedule) {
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

function adStatus(ad) {
  if (ad.lastError) return { label: 'Ошибка', tone: 'danger' };
  if (!ad.enabled) {
    if (ad.schedule?.type === 'once' && Number(ad.sentCount) > 0) return { label: 'Отправлен', tone: 'ok' };
    return { label: 'Пауза', tone: 'muted' };
  }
  return { label: 'Активен', tone: 'ok' };
}

function makeDraft(ad) {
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

function adToPayload(ad, chatId, overrides = {}) {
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

function draftToPayload(draft, chatId) {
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

export default function AdsTab({ chatId, chatTitle }) {
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    if (!chatId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ads?chatId=${chatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось загрузить рекламные посты.' });
        setAds([]);
        return;
      }
      setAds(Array.isArray(data.ads) ? data.ads : []);
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при загрузке рекламных постов.' });
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    setDraft(null);
    setNotice(null);
    load();
  }, [chatId, load]);

  const setDraftField = (key, value) => setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));

  const toggleDay = (day) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const has = prev.schedDays.includes(day);
      return {
        ...prev,
        schedDays: has ? prev.schedDays.filter((d) => d !== day) : [...prev.schedDays, day].sort((a, b) => a - b),
      };
    });
  };

  const save = async () => {
    if (!draft || saving) return;
    if (!draft.text.trim()) {
      setNotice({ kind: 'error', text: 'Введите текст сообщения.' });
      return;
    }
    if (draft.schedType === 'once' && !draft.schedRunAtLocal) {
      setNotice({ kind: 'error', text: 'Укажите дату и время отправки.' });
      return;
    }
    if (draft.schedType === 'weekly' && !draft.schedDays.length) {
      setNotice({ kind: 'error', text: 'Выберите хотя бы один день недели.' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ads', {
        method: draft.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftToPayload(draft, chatId)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось сохранить пост.' });
        return;
      }
      setDraft(null);
      setNotice({ kind: 'ok', text: draft.id ? 'Пост обновлён.' : 'Пост создан.' });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при сохранении.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const res = await fetch('/api/admin/ads', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adToPayload(ad, chatId, { enabled: !(ad.enabled !== false) })),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось изменить статус поста.' });
        return;
      }
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети.' });
    } finally {
      setBusyId('');
    }
  };

  const sendNow = async (ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const res = await fetch('/api/admin/ads/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, id: ad.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось отправить пост.' });
        await load();
        return;
      }
      setNotice({ kind: 'ok', text: `Пост «${ad.name || 'Без названия'}» отправлен в чат.` });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при отправке.' });
    } finally {
      setBusyId('');
    }
  };

  const remove = async (ad) => {
    if (busyId) return;
    if (!window.confirm(`Удалить рекламный пост «${ad.name || 'Без названия'}»?`)) return;
    setBusyId(ad.id);
    try {
      const res = await fetch(
        `/api/admin/ads?chatId=${chatId}&id=${encodeURIComponent(ad.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось удалить пост.' });
        return;
      }
      setNotice({ kind: 'ok', text: 'Пост удалён.' });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при удалении.' });
    } finally {
      setBusyId('');
    }
  };

  const cronUrl =
    (typeof window !== 'undefined' ? window.location.origin : '') + '/api/cron/ads';

  const copyCronUrl = async () => {
    try {
      await navigator.clipboard.writeText(cronUrl);
      setNotice({ kind: 'ok', text: 'URL cron-запроса скопирован (секрет добавьте сами: ?secret=…).' });
    } catch {
      setNotice({ kind: 'error', text: 'Не удалось скопировать — скопируйте URL вручную.' });
    }
  };

  return (
    <div className="stack">
      {notice && (
        <div className={`alert ${notice.kind === 'error' ? 'alert-error' : 'alert-ok'}`}>
          <div className="page-alert-row">
            <span>{notice.text}</span>
            <button type="button" className="alert-close" onClick={() => setNotice(null)}>
              ✕
            </button>
          </div>
        </div>
      )}

      <Card
        title="⏰ Автозапуск по расписанию (cron)"
        subtitle="Vercel — serverless, поэтому расписание запускает внешний cron-запрос к защищённому эндпоинту. Без него посты по расписанию не отправляются (кнопка «Отправить сейчас» работает всегда)."
      >
        <div className="field">
          <div className="field-label">URL для cron (cron-job.org, каждую минуту)</div>
          <div className="code-row">
            <code>{cronUrl}?secret=ВАШ_СЕКРЕТ</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyCronUrl}>
              Копировать URL
            </button>
          </div>
          <div className="field-hint">
            Вместо <code>ВАШ_СЕКРЕТ</code> подставьте секрет настройки из «Основные → Бот и доступ →
            Секреты → Секрет настройки и cron» (если он не задан — используется секрет вебхука).
            В cron-job.org создайте задание: URL выше, интервал «каждую минуту», метод GET. Эндпоинт
            вернёт JSON вида <code>{'{'}"ok":true,"sent":0,"deleted":0{'}'}</code>.
          </div>
        </div>
      </Card>

      <Card
        title="📣 Рекламные посты"
        subtitle={`Посты от имени бота в чате «${chatTitle || 'выбранный чат'}». Расписание, кнопка, закрепление и автоудаление — в каждом посте.`}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setDraft(makeDraft(null))}
            disabled={!chatId || Boolean(draft)}
          >
            + Новый пост
          </button>
        }
      >
        {draft && (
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

            <Field
              label="Текст сообщения (HTML)"
              hint="Поддерживаются теги Telegram: <b>, <i>, <u>, <s>, <a href=…>, <code>, <pre>, <blockquote>. Для поста с фото это подпись — до 1024 символов."
            >
              <TextArea
                rows={6}
                value={draft.text}
                onChange={(v) => setDraftField('text', v)}
                placeholder={'🔥 <b>Анонс!</b>\nСегодня в 20:00 встреча…'}
              />
            </Field>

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
        )}

        {loading && !ads.length && !draft ? (
          <div className="empty">Загрузка рекламных постов…</div>
        ) : !ads.length && !draft ? (
          <div className="empty">
            Рекламных постов пока нет. Нажмите «+ Новый пост», чтобы создать первый.
          </div>
        ) : (
          <div className="ad-list">
            {ads.map((ad) => {
              const status = adStatus(ad);
              const isBusy = busyId === ad.id;
              return (
                <div className="ad-card" key={ad.id}>
                  <div className="ad-head">
                    <div className="ad-title-wrap">
                      <div className="ad-title">{ad.name || 'Без названия'}</div>
                      <div className="ad-schedule">{describeSchedule(ad.schedule)}</div>
                    </div>
                    <span className={`pill pill-${status.tone}`}>{status.label}</span>
                  </div>
                  <div className="ad-text">{ad.text}</div>
                  <div className="ad-meta">
                    {ad.enabled && ad.nextRunAt ? (
                      <span>Следующая отправка: {formatDateTime(ad.nextRunAt)}</span>
                    ) : null}
                    <span>Отправок: {Number(ad.sentCount) || 0}</span>
                    {ad.lastRunAt ? <span>Последняя: {formatDateTime(ad.lastRunAt)}</span> : null}
                    {ad.photoUrl ? <span>С фото</span> : null}
                    {ad.buttonUrl ? <span>С кнопкой</span> : null}
                    {ad.pin ? <span>Закрепить</span> : null}
                    {Number(ad.deleteAfterMinutes) > 0 ? (
                      <span>Автоудаление: {ad.deleteAfterMinutes} мин</span>
                    ) : null}
                  </div>
                  {ad.lastError && <div className="ad-error">Ошибка: {ad.lastError}</div>}
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => sendNow(ad)}
                      disabled={isBusy}
                    >
                      {isBusy ? '…' : 'Отправить сейчас'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => toggleEnabled(ad)}
                      disabled={isBusy}
                    >
                      {ad.enabled !== false ? 'Пауза' : 'Возобновить'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setDraft(makeDraft(ad));
                        setNotice(null);
                        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      disabled={isBusy}
                    >
                      Изменить
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-danger-ghost btn-sm"
                      onClick={() => remove(ad)}
                      disabled={isBusy}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
