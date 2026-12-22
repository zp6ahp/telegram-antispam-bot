'use client';

import { useRef, useState } from 'react';
import { Field, TextArea } from '../ui';
import { FORMATS, getFormatState, applyFormatToValue, applyLinkToValue } from './formatText';

export default function FormattedTextEditor({ value, onChange, onError, rows = 6, placeholder = '🔥 <b>Анонс!</b>\nСегодня в 20:00 встреча…' }) {
  const textRef = useRef(null);
  const [fmtState, setFmtState] = useState({});

  const readSelection = () => {
    const el = textRef.current;
    if (!el) return null;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    return { start, end, value: el.value || '' };
  };

  const updateFmtState = () => {
    const sel = readSelection();
    if (!sel) return;
    setFmtState(getFormatState(sel));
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
    if (!sel) return;
    const { nextValue, selStart, selEnd } = applyFormatToValue({ ...sel, fmt });
    onChange(nextValue);
    selectRange(selStart, selEnd);
  };

  const applyLink = () => {
    const sel = readSelection();
    if (!sel) return;
    const selected = sel.value.slice(sel.start, sel.end);
    const isExisting = /^<a\s+href="([^"]*)">([\s\S]*)<\/a>$/i.test(selected);
    const aroundLink = /<a\s+href="[^"]*">$/i.test(sel.value.slice(0, sel.start)) && sel.value.slice(sel.end).startsWith('</a>');
    let url = '';
    if (!isExisting && !aroundLink) {
      url = window.prompt('Введите ссылку (начинается с https://):', 'https://');
      if (url === null) return;
      const clean = url.trim();
      if (!/^https?:\/\//i.test(clean)) {
        onError?.('Ссылка должна начинаться с http:// или https://');
        return;
      }
      url = clean;
    }
    const { nextValue, selStart, selEnd } = applyLinkToValue({ ...sel, url });
    onChange(nextValue);
    selectRange(selStart, selEnd);
  };

  return (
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
        rows={rows}
        value={value}
        onChange={(v) => onChange(v)}
        onSelect={updateFmtState}
        onKeyUp={updateFmtState}
        onClick={updateFmtState}
        placeholder={placeholder}
      />
    </Field>
  );
}
