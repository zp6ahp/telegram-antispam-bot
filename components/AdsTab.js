'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Field, TextInput, TextArea, Select, NumberInput, Toggle } from './ui';

const FORMATS = [
  { id: 'b', label: 'Ж', title: 'Жирный (нажмите ещё раз, чтобы убрать)', open: '<b>', close: '</b>', ph: 'жирный текст' },
  { id: 'i', label: 'К', title: 'Курсив', open: '<i>', close: '</i>', ph: 'курсив' },
  { id: 'u', label: 'Ч', title: 'Подчёркнутый', open: '<u>', close: '</u>', ph: 'подчёркнутый' },
  { id: 's', label: 'З', title: 'Зачёркнутый', open: '<s>', close: '</s>', ph: 'зачёркнутый' },
  { id: 'code', label: '</>', title: 'Моноширинный (code)', open: '<code>', close: '</code>', ph: 'код' },
  { id: 'quote', label: '❝', title: 'Цитата', open: '<blockquote>', close: '</blockquote>', ph: 'цитата' },
];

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
  const textRef = useRef(null);
  const [fmtState, setFmtState] = useState({});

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

  const readSelection = () => {
    const el = textRef.current;
    if (!el) return null;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const value = el.value || '';
    return {
      start,
      end,
      value,
      selected: value.slice(start, end),
      before: value.slice(0, start),
      after: value.slice(end),
    };
  };

  const updateFmtState = () => {
    const sel = readSelection();
    if (!sel) return;
    const next = {};
    for (const f of FORMATS) {
      const inSel =
        sel.selected.startsWith(f.open) &&
        sel.selected.endsWith(f.close) &&
        sel.selected.length >= f.open.length + f.close.length;
      const around = sel.before.endsWith(f.open) && sel.after.startsWith(f.close);
      next[f.id] = inSel || around;
    }
    next.link = /<a\s+href="[^"]*">$/i.test(sel.before) && sel.after.startsWith('</a>');
    setFmtState(next);
  };

  const selectRange = (start, end) => {
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (!el) return;
      el.focus();
      try {
        el.setSelectionRange(start, end);
      } catch {
        /* ignore */
      }
      updateFmtState();
    });
  };

  const applyFormat = (fmt) => {
    const sel = readSelection();
    if (!sel || !draft) return;
    let nextValue;
    let selStart;
    let selEnd;

    if (
      sel.selected.startsWith(fmt.open) &&
      sel.selected.endsWith(fmt.close) &&
      sel.selected.length >= fmt.open.length + fmt.close.length
    ) {
      const inner = sel.selected.slice(fmt.open.length, sel.selected.length - fmt.close.length);
      nextValue = sel.before + inner + sel.after;
      selStart = sel.start;
      selEnd = sel.start + inner.length;
    } else if (sel.before.endsWith(fmt.open) && sel.after.startsWith(fmt.close)) {
      const newBefore = sel.before.slice(0, -fmt.open.length);
      const newAfter = sel.after.slice(fmt.close.length);
      nextValue = newBefore + sel.selected + newAfter;
      selStart = sel.start - fmt.open.length;
      selEnd = selStart + sel.selected.length;
    } else {
      const inner = sel.selected || fmt.ph;
      nextValue = sel.before + fmt.open + inner + fmt.close + sel.after;
      selStart = sel.start + fmt.open.length;
      selEnd = selStart + inner.length;
    }
    setDraftField('text', nextValue);
    selectRange(selStart, selEnd);
  };

  const applyLink = () => {
    const sel = readSelection();
    if (!sel) return;
    const existing = /^<a\s+href="([^"]*)">([\s\S]*)<\/a>$/i.exec(sel.selected);
    if (existing) {
      setDraftField('text', sel.before + existing[2] + sel.after);
      selectRange(sel.start, sel.start + existing[2].length);
      return;
    }
    const aroundLink = /<a\s+href="[^"]*">$/i.test(sel.before) && sel.after.startsWith('</a>');
    if (aroundLink) {
      const newBefore = sel.before.replace(/<a\s+href="[^"]*">$/i, '');
      const newAfter = sel.after.slice('</a>'.length);
      setDraftField('text', newBefore + sel.selected + newAfter);
      selectRange(newBefore.length, newBefore.length + sel.selected.length);
      return;
    }
    const url = window.prompt('Введите ссылку (начинается с https://):', 'https://');
    if (url === null) return;
    const clean = url.trim();
    if (!/^https?:\/\//i.test(clean)) {
      setNotice({ kind: 'error', text: 'Ссылка должна начинаться с http:// или https://' });
      return;
    }
    const safeUrl = clean.replace(/"/g, '&quot;');
    const inner = sel.selected || 'текст ссылки';
    const open = `<a href="${safeUrl}">`;
    const nextValue = sel.before + open + inner + '</a>' + sel.after;
    setDraftField('text', nextValue);
    selectRange(sel.start + open.length, sel.start + open.length + inner.length);
  };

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
        title="📣 Рекламные посты"
        subtitle={`Посты от имени бота в чате «${chatTitle || 'выбранный чат'}». Расписание, кнопка, закрепление и автоудаление — в каждом посте. Автозапуск по расписанию настраивается в «Основные → Бот и доступ → Cron».`}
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
              label="Текст сообщения"
              hint="Выделите текст и нажмите кнопку форматирования — HTML-теги подставятся сами (повторное нажатие убирает формат). Можно по-прежнему вставлять и свой HTML: <b>, <i>, <u>, <s>, <a href=…>, <code>, <pre>, <blockquote>. Для поста с фото это подпись — до 1024 символов."
            >
              <div className="fmt-toolbar" role="toolbar" aria-label="Форматирование текста">
                {FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`fmt-btn fmt-${f.id} ${fmtState[f.id] ? 'active' : ''}`}
                    title={f.title}
                    aria-label={f.title}
                    aria-pressed={Boolean(fmtState[f.id])}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat(f)}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`fmt-btn ${fmtState.link ? 'active' : ''}`}
                  title="Вставить ссылку (если выделен текст — он станет текстом ссылки)"
                  aria-label="Вставить ссылку"
                  aria-pressed={Boolean(fmtState.link)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={applyLink}
                >
                  🔗
                </button>
              </div>
              <TextArea
                textareaRef={textRef}
                rows={6}
                value={draft.text}
                onChange={(v) => setDraftField('text', v)}
                onSelect={updateFmtState}
                onKeyUp={updateFmtState}
                onClick={updateFmtState}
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
