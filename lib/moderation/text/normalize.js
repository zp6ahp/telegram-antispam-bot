// @ts-check
const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;
/** @type {Record<string, string>} */
const HOMOGLYPHS = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  i: 'и',
};

/** Приводит текст к виду, устойчивому к обходам фильтра (регистр, латиница-двойники, zero-width). */
/** @param {any} text @returns {string} */
export function normalizeText(text) {
  let s = String(text || '')
    .normalize('NFKC')
    .toLowerCase();
  s = s.replace(ZERO_WIDTH_RE, '');
  s = s.replace(/[a-z]/g, (ch) => HOMOGLYPHS[ch] || ch);
  s = s
    .replace(/ё/g, 'е')
    .replace(/[ії]/g, 'и')
    .replace(/є/g, 'е')
    .replace(/ґ/g, 'г');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** @param {any} text @returns {string} */
export function hashText(text) {
  const s = normalizeText(text);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
