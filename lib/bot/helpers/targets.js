// @ts-check
import { parseDuration } from '../../format.js';

/** @param {unknown} text @returns {string[]} */
export function splitTokens(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** @param {unknown} argsText @returns {string} */
export function stripTargetToken(argsText) {
  const tokens = splitTokens(argsText);
  if (!tokens.length) return '';
  // Первый токен — цель команды (@username, упоминание или ID); остальное — причина.
  return tokens.slice(1).join(' ');
}

/**
 * Определяет пользователя-цель команды: из ответа (reply), из text_mention
 * или по числовому ID в начале текста.
 * @param {AsbBotContext} ctx
 * @param {string} [argsText]
 * @returns {{user: AsbTelegramUser, reasonText: string, fromReply?: boolean, numeric?: boolean}|null}
 */
export function resolveTarget(ctx, argsText = '') {
  const msg = /** @type {AsbTelegramMessage} */ (ctx.msg || ctx.message || {});
  const replied = msg.reply_to_message;
  if (replied?.from) {
    if (replied.from.is_bot) return null;
    return { user: replied.from, reasonText: String(argsText || '').trim(), fromReply: true };
  }
  const entities = msg.entities || [];
  for (const entity of entities) {
    if (entity.type === 'text_mention' && entity.user && !entity.user.is_bot) {
      return {
        user: entity.user,
        reasonText: stripTargetToken(argsText),
        fromReply: false,
      };
    }
  }
  const tokens = splitTokens(argsText);
  if (tokens.length) {
    const m = tokens[0].match(/^(?:id)?(\d{4,})$/i);
    if (m) {
      const id = Number(m[1]);
      return {
        user: { id, first_name: `ID ${id}` },
        reasonText: tokens.slice(1).join(' '),
        fromReply: false,
        numeric: true,
      };
    }
  }
  return null;
}

/** Для /mute: вытаскивает длительность из начала текста команды. */
/** @param {AsbBotContext} ctx @param {unknown} raw @returns {{ durationMs: number|null, rest: string }} */
export function parseLeadingDuration(ctx, raw) {
  const tokens = splitTokens(raw);
  if (!tokens.length) return { durationMs: null, rest: String(raw || '').trim() };
  const first = tokens[0];
  const hasUnit = /[a-zа-яё]/i.test(first);
  const isReply = Boolean((ctx.msg || ctx.message)?.reply_to_message);
  const nextLooksLikeTarget =
    tokens.length >= 2 && (/^(?:id)?\d{4,}$/i.test(tokens[1]) || tokens[1].startsWith('@'));
  const ms = parseDuration(first);
  if (ms && (hasUnit || isReply || nextLooksLikeTarget)) {
    return { durationMs: ms, rest: tokens.slice(1).join(' ') };
  }
  return { durationMs: null, rest: String(raw || '').trim() };
}
