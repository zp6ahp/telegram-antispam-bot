'use client';

import { useRef, useState } from 'react';
import { Field, TextArea } from '../ui';
import { getFormats, getFormatState, applyFormatToValue, applyLinkToValue, type TextFormat } from './formatText';
import { useI18n } from '../i18n/I18nProvider';

export interface FormattedTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  onError?: (message: string) => void;
  rows?: number;
  placeholder?: string;
}

export default function FormattedTextEditor({
  value,
  onChange,
  onError,
  rows = 6,
  placeholder,
}: FormattedTextEditorProps) {
  const { t, locale } = useI18n();
  const formats = getFormats(locale);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const [fmtState, setFmtState] = useState<Record<string, boolean>>({});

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

  const selectRange = (start: number, end: number) => {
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

  const applyFormat = (fmt: TextFormat) => {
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
      const prompted = window.prompt(t('ads.editor.linkPrompt'), 'https://');
      if (prompted === null) return;
      const clean = prompted.trim();
      if (!/^https?:\/\//i.test(clean)) {
        onError?.(t('ads.editor.linkInvalid'));
        return;
      }
      url = clean;
    }
    const { nextValue, selStart, selEnd } = applyLinkToValue({
      ...sel,
      url,
      placeholder: t('ads.format.linkPlaceholder'),
    });
    onChange(nextValue);
    selectRange(selStart, selEnd);
  };

  return (
    <Field label={t('ads.editor.text.label')} hint={t('ads.editor.text.hint')}>
      <div className="fmt-toolbar" role="toolbar" aria-label={t('ads.editor.toolbar.aria')}>
        {formats.map((f) => (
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
          title={t('ads.editor.link.title')}
          aria-label={t('ads.editor.link.aria')}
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
        placeholder={placeholder ?? t('ads.editor.placeholder')}
      />
    </Field>
  );
}
