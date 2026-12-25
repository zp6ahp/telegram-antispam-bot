// @ts-check
import { truncate } from '../../format.js';
import { normalizeText } from './normalize.js';
import { t, DEFAULT_LOCALE} from '../../i18n/index.js';

/** @param {any} s @returns {string} */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Проверяет текст на стоп-слова (обычные или regex).
 * Список стоп-слов общий для всех языков интерфейса.
 * @param {unknown} text
 * @param {AsbStopWordsSettings} st
 * @param {string} [locale]
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeStopWords(text, st, locale = DEFAULT_LOCALE) {
  const words = st.words || [];
  if (!words.length) return { hit: false };

  if (st.useRegex) {
    const raw = String(text || '');
    for (const pattern of words) {
      try {
        const re = new RegExp(pattern, 'iu');
        if (re.test(raw)) {
          return { hit: true, reason: t(locale, 'mod.reason.stopRegex', { value: truncate(pattern, 60) }) };
        }
      } catch {
        /* некорректное выражение пропускаем */
      }
    }
    return { hit: false };
  }

  const norm = normalizeText(text);
  if (!norm) return { hit: false };
  const compact = norm.replace(/[^\p{L}\p{N}]+/gu, '');

  for (const word of words) {
    const nw = normalizeText(word);
    if (!nw) continue;
    if (st.matchSubstring) {
      if (norm.includes(nw)) {
        return { hit: true, reason: t(locale, 'mod.reason.stop', { value: truncate(word, 60) }) };
      }
      const nwc = nw.replace(/[^\p{L}\p{N}]+/gu, '');
      if (nwc.length >= 5 && compact.includes(nwc)) {
        return { hit: true, reason: t(locale, 'mod.reason.stop', { value: truncate(word, 60) }) };
      }
    } else {
      try {
        const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(nw)}(?=$|[^\\p{L}\\p{N}])`, 'u');
        if (re.test(norm)) {
          return { hit: true, reason: t(locale, 'mod.reason.stop', { value: truncate(word, 60) }) };
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { hit: false };
}
