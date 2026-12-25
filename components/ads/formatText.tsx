import { t, DEFAULT_LOCALE } from '../../lib/i18n/client.ts';

export interface FormatBase {
  id: string;
  open: string;
  close: string;
}

export interface TextFormat extends FormatBase {
  label: string;
  title: string;
  ph: string;
}

export interface TextSelection {
  value: string;
  start: number;
  end: number;
}

export const FORMAT_BASE: FormatBase[] = [
  { id: 'b', open: '<b>', close: '</b>' },
  { id: 'i', open: '<i>', close: '</i>' },
  { id: 'u', open: '<u>', close: '</u>' },
  { id: 's', open: '<s>', close: '</s>' },
  { id: 'code', open: '<code>', close: '</code>' },
  { id: 'quote', open: '<blockquote>', close: '</blockquote>' },
];

export function getFormats(locale: string = DEFAULT_LOCALE): TextFormat[] {
  return FORMAT_BASE.map((base) => ({
    ...base,
    label: t(locale, `ads.format.${base.id}.label`),
    title: t(locale, `ads.format.${base.id}.title`),
    ph: t(locale, `ads.format.${base.id}.ph`),
  }));
}

export const FORMATS = getFormats(DEFAULT_LOCALE);

export function getFormatState({ value, start, end }: TextSelection): Record<string, boolean> {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  const next: Record<string, boolean> = {};
  for (const f of FORMAT_BASE) {
    const inSel =
      selected.startsWith(f.open) &&
      selected.endsWith(f.close) &&
      selected.length >= f.open.length + f.close.length;
    const around = before.endsWith(f.open) && after.startsWith(f.close);
    next[f.id] = inSel || around;
  }
  next.link = /<a\s+href="[^"]*">$/i.test(before) && after.startsWith('</a>');
  return next;
}

export interface ApplyFormatInput extends TextSelection {
  fmt: TextFormat;
}

export function applyFormatToValue({ value, start, end, fmt }: ApplyFormatInput) {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  let nextValue: string;
  let selStart: number;
  let selEnd: number;

  if (
    selected.startsWith(fmt.open) &&
    selected.endsWith(fmt.close) &&
    selected.length >= fmt.open.length + fmt.close.length
  ) {
    const inner = selected.slice(fmt.open.length, selected.length - fmt.close.length);
    nextValue = before + inner + after;
    selStart = start;
    selEnd = start + inner.length;
  } else if (before.endsWith(fmt.open) && after.startsWith(fmt.close)) {
    const newBefore = before.slice(0, -fmt.open.length);
    const newAfter = after.slice(fmt.close.length);
    nextValue = newBefore + selected + newAfter;
    selStart = start - fmt.open.length;
    selEnd = selStart + selected.length;
  } else {
    const inner = selected || fmt.ph;
    nextValue = before + fmt.open + inner + fmt.close + after;
    selStart = start + fmt.open.length;
    selEnd = selStart + inner.length;
  }
  return { nextValue, selStart, selEnd };
}

export interface ApplyLinkInput extends TextSelection {
  url: string;
  placeholder?: string | null;
}

export function applyLinkToValue({ value, start, end, url, placeholder = null }: ApplyLinkInput) {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  const existing = /^<a\s+href="([^"]*)">([\s\S]*)<\/a>$/i.exec(selected);
  if (existing) {
    return {
      nextValue: before + existing[2] + after,
      selStart: start,
      selEnd: start + existing[2].length,
    };
  }
  const aroundLink = /<a\s+href="[^"]*">$/i.test(before) && after.startsWith('</a>');
  if (aroundLink) {
    const newBefore = before.replace(/<a\s+href="[^"]*">$/i, '');
    const newAfter = after.slice('</a>'.length);
    return {
      nextValue: newBefore + selected + newAfter,
      selStart: newBefore.length,
      selEnd: newBefore.length + selected.length,
    };
  }
  const safeUrl = String(url).replace(/"/g, '&quot;');
  const inner = selected || placeholder || t(DEFAULT_LOCALE, 'ads.format.linkPlaceholder');
  const open = `<a href="${safeUrl}">`;
  const nextValue = `${before}${open}${inner}</a>${after}`;
  return {
    nextValue,
    selStart: start + open.length,
    selEnd: start + open.length + inner.length,
  };
}
