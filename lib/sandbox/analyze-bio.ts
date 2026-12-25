import type { AsbSettings } from '@/types/domain.ts';
import { analyzeStopWords } from '../moderation/text/stopwords.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

/** Эвристика для описания профиля (bio): ссылка/инвайт/@username вместе со стоп-словом. */
export function analyzeBio(
  bio: unknown,
  settings: AsbSettings,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
  const text = String(bio || '').trim();
  if (!text) return { hit: false };
  const hasLink =
    /(?:https?:\/\/|t\.me\/|www\.)/i.test(text) ||
    /(^|[^\w])@[a-zA-Z][a-zA-Z0-9_]{3,}/.test(text);
  if (!hasLink) return { hit: false };
  if (!settings.stopWords?.enabled) return { hit: false };
  const stop = analyzeStopWords(text, settings.stopWords, locale);
  if (stop.hit) {
    return { hit: true, reason: t(locale, 'mod.reason.sandbox.bio', { detail: stop.reason }) };
  }
  return { hit: false };
}
