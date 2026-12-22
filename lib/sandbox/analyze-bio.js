import { analyzeStopWords } from '../moderation/text/stopwords.js';

/**
 * Эвристика для описания профиля (bio): ссылка/инвайт/@username вместе со стоп-словом.
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeBio(bio, settings) {
  const text = String(bio || '').trim();
  if (!text) return { hit: false };
  const hasLink =
    /(?:https?:\/\/|t\.me\/|www\.)/i.test(text) ||
    /(^|[^\w])@[a-zA-Z][a-zA-Z0-9_]{3,}/.test(text);
  if (!hasLink) return { hit: false };
  if (!settings.stopWords?.enabled) return { hit: false };
  const stop = analyzeStopWords(text, settings.stopWords);
  if (stop.hit) {
    return { hit: true, reason: `Подозрительная ссылка в описании профиля (${stop.reason})` };
  }
  return { hit: false };
}
