// @ts-check
import { t, DEFAULT_LOCALE} from '../../i18n/index.js';

/** @param {unknown} text @param {AsbCapsSettings} st @param {string} [locale] @returns {{hit:boolean, reason?:string}} */
export function analyzeCaps(text, st, locale = DEFAULT_LOCALE) {
  const letters = Array.from(String(text || '')).filter((c) => /\p{L}/u.test(c));
  if (letters.length < st.minLength) return { hit: false };
  const upper = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  const percent = Math.round((upper / letters.length) * 100);
  if (percent >= st.percent) {
    return { hit: true, reason: t(locale, 'mod.reason.caps', { percent }) };
  }
  return { hit: false };
}

/** @param {unknown} text @param {AsbEmojiSettings} st @param {string} [locale] @returns {{hit:boolean, reason?:string}} */
export function analyzeEmoji(text, st, locale = DEFAULT_LOCALE) {
  const matches = String(text || '').match(/\p{Extended_Pictographic}/gu) || [];
  if (matches.length > st.maxCount) {
    return { hit: true, reason: t(locale, 'mod.reason.emoji', { count: matches.length }) };
  }
  return { hit: false };
}

/** @param {AsbTelegramMessage | null | undefined} msg @returns {boolean} */
export function isChannelForward(msg) {
  if (!msg || msg.is_automatic_forward) return false;
  if (msg.forward_origin?.type === 'channel') return true;
  if (msg.forward_from_chat?.type === 'channel') return true;
  return false;
}
