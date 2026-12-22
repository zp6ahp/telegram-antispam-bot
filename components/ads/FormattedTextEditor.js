'use client';

import { useRef, useState } from 'react';
import { Field, TextArea } from '../ui';

const FORMATS = [
  { id: 'b', label: 'Ж', title: 'Жирный (нажмите ещё раз, чтобы убрать)', open: '<b>', close: '</b>', ph: 'жирный текст' },
  { id: 'i', label: 'К', title: 'Курсив', open: '<i>', close: '</i>', ph: 'курсив' },
  { id: 'u', label: 'Ч', title: 'Подчёркнутый', open: '<u>', close: '</u>', ph: 'подчёркнутый' },
  { id: 's', label: 'З', title: 'Зачёркнутый', open: '<s>', close: '</s>', ph: 'зачёркнутый' },
  { id: 'code', label: '</>', title: 'Моноширинный (code)', open: '<code>', close: '</code>', ph: 'код' },
  { id: 'quote', label: '❝', title: 'Цитата', open: '<blockquote>', close: '</blockquote>', ph: 'цитата' },
];

export default function FormattedTextEditor({ value, onChange, onError, rows = 6, placeholder = '🔥 <b>Анонс!</b>\nСегодня в 20:00 встреча…' }) {
  const textRef = useRef(null);
  const [fmtState, setFmtState] = useState({});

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
    if (!sel) return;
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
    onChange(nextValue);
    selectRange(selStart, selEnd);
  };

  const applyLink = () => {
    const sel = readSelection();
    if (!sel) return;
    const existing = /^<a\s+href="([^"]*)">([\s\S]*)<\/a>$/i.exec(sel.selected);
    if (existing) {
      onChange(sel.before + existing[2] + sel.after);
      selectRange(sel.start, sel.start + existing[2].length);
      return;
    }
    const aroundLink = /<a\s+href="[^"]*">$/i.test(sel.before) && sel.after.startsWith('</a>');
    if (aroundLink) {
      const newBefore = sel.before.replace(/<a\s+href="[^"]*">$/i, '');
      const newAfter = sel.after.slice('</a>'.length);
      onChange(newBefore + sel.selected + newAfter);
      selectRange(newBefore.length, newBefore.length + sel.selected.length);
      return;
    }
    const url = window.prompt('Введите ссылку (начинается с https://):', 'https://');
    if (url === null) return;
    const clean = url.trim();
    if (!/^https?:\/\//i.test(clean)) {
      onError?.('Ссылка должна начинаться с http:// или https://');
      return;
    }
    const safeUrl = clean.replace(/"/g, '&quot;');
    const inner = sel.selected || 'текст ссылки';
    const open = `<a href="${safeUrl}">`;
    const nextValue = sel.before + open + inner + '</a>' + sel.after;
    onChange(nextValue);
    selectRange(sel.start + open.length, sel.start + open.length + inner.length);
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
