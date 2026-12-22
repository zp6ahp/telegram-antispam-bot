export const FORMATS = [
  { id: 'b', label: 'Ж', title: 'Жирный (нажмите ещё раз, чтобы убрать)', open: '<b>', close: '</b>', ph: 'жирный текст' },
  { id: 'i', label: 'К', title: 'Курсив', open: '<i>', close: '</i>', ph: 'курсив' },
  { id: 'u', label: 'Ч', title: 'Подчёркнутый', open: '<u>', close: '</u>', ph: 'подчёркнутый' },
  { id: 's', label: 'З', title: 'Зачёркнутый', open: '<s>', close: '</s>', ph: 'зачёркнутый' },
  { id: 'code', label: '</>', title: 'Моноширинный (code)', open: '<code>', close: '</code>', ph: 'код' },
  { id: 'quote', label: '❝', title: 'Цитата', open: '<blockquote>', close: '</blockquote>', ph: 'цитата' },
];

export function getFormatState({ value, start, end }) {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  const next = {};
  for (const f of FORMATS) {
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

export function applyFormatToValue({ value, start, end, fmt }) {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  let nextValue;
  let selStart;
  let selEnd;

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

export function applyLinkToValue({ value, start, end, url }) {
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
  const inner = selected || 'текст ссылки';
  const open = `<a href="${safeUrl}">`;
  const nextValue = before + open + inner + '</a>' + after;
  return {
    nextValue,
    selStart: start + open.length,
    selEnd: start + open.length + inner.length,
  };
}
