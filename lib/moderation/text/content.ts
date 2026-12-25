import type { AsbCapsSettings, AsbEmojiSettings, AsbTelegramMessage } from '@/types/domain.ts';
// @ts-check
import { t, DEFAULT_LOCALE} from '../../i18n/index.ts';

export function analyzeCaps(
  text: unknown,
  st: AsbCapsSettings,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
  const letters = Array.from(String(text || '')).filter((c) => /\p{L}/u.test(c));
  if (letters.length < st.minLength) return { hit: false };
  const upper = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  const percent = Math.round((upper / letters.length) * 100);
  if (percent >= st.percent) {
    return { hit: true, reason: t(locale, 'mod.reason.caps', { percent }) };
  }
  return { hit: false };
}

export function analyzeEmoji(
  text: unknown,
  st: AsbEmojiSettings,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
  const matches = String(text || '').match(/\p{Extended_Pictographic}/gu) || [];
  if (matches.length > st.maxCount) {
    return { hit: true, reason: t(locale, 'mod.reason.emoji', { count: matches.length }) };
  }
  return { hit: false };
}

export function isChannelForward(msg: AsbTelegramMessage | null | undefined): boolean {
  if (!msg || msg.is_automatic_forward) return false;
  if (msg.forward_origin?.type === 'channel') return true;
  if (msg.forward_from_chat?.type === 'channel') return true;
  return false;
}
