import type { AsbStopWordsSettings } from '@/types/domain.ts';
// @ts-check
import { truncate } from '../../format.ts';
import { normalizeText } from './normalize.ts';
import { t, DEFAULT_LOCALE} from '../../i18n/index.ts';

function escapeRegExp(s: unknown): string {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Проверяет текст на стоп-слова (обычные или regex).
 * Список стоп-слов общий для всех языков интерфейса.
 */
export function analyzeStopWords(
  text: unknown,
  st: AsbStopWordsSettings,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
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
