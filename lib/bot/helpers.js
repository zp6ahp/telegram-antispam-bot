import { getConfig } from '../runtime-config.js';
import { getAccessibleChats } from '../auth.js';
import { getSettings } from '../settings-store.js';
import { tg, isGlobalAdmin, isChatAdmin } from '../telegram.js';
import { logEvent } from '../moderation.js';
import { fullName, parseDuration } from '../format.js';

export function splitTokens(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function moderatorName(user) {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

export async function replyHtml(ctx, html, extra = {}) {
  try {
    return await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
  } catch (error) {
    console.warn('[reply]', error?.description || error?.message);
    return null;
  }
}

export async function ensureAdmin(ctx) {
  if (!ctx.chat) return false;
  if (ctx.chat.type === 'private') {
    try {
      await ctx.reply('ℹ️ Эта команда работает в групповых чатах.');
    } catch {
      /* ignore */
    }
    return false;
  }
  if (await isChatAdmin(ctx.chat.id, ctx.from.id)) return true;
  await replyHtml(ctx, '⛔ Эта команда доступна только администраторам чата.');
  return false;
}

export function stripTargetToken(argsText, user) {
  const tokens = splitTokens(argsText);
  if (!tokens.length) return '';
  const first = tokens[0].toLowerCase();
  if (user?.username && first === `@${String(user.username).toLowerCase()}`) {
    return tokens.slice(1).join(' ');
  }
  return tokens.slice(1).join(' ');
}

/**
 * Определяет пользователя-цель команды: из ответа (reply), из text_mention
 * или по числовому ID в начале текста.
 * @returns {{user: object, reasonText: string}|null}
 */
export function resolveTarget(ctx, argsText = '') {
  const msg = ctx.msg || ctx.message || {};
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
        reasonText: stripTargetToken(argsText, entity.user),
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

export async function logManual(ctx, type, user, reason, extra = {}) {
  const chatId = ctx.chat.id;
  const settings = await getSettings(chatId);
  return logEvent({
    api: ctx.api,
    chatId,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: {
      type,
      ...(user ? { userId: user.id, userName: fullName(user) } : {}),
      reason,
      by: moderatorName(ctx.from),
      ...extra,
    },
  });
}

export async function openChatPanel(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Веб-панель недоступна: не задана переменная окружения <code>APP_URL</code>.'
    );
  }
  const username = ctx.me?.username;
  if (!username) {
    return replyHtml(ctx, '⚠️ Не удалось определить username бота. Попробуйте позже.');
  }
  const startUrl = `https://t.me/${username}?start=admin`;
  await replyHtml(
    ctx,
    '⚙️ Настройки чата открываются в веб-панели.\n\nНажмите кнопку ниже — откроется личный чат с ботом. Отправьте /admin и нажмите «Открыть панель».',
    { reply_markup: { inline_keyboard: [[{ text: '⚙️ Открыть панель настроек', url: startUrl }]] } }
  );
}

export async function openAdminPanelPrivate(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Не задана переменная окружения <code>APP_URL</code> — веб-панель недоступна.'
    );
  }
  const global = await isGlobalAdmin(ctx.from.id);
  if (!global) {
    let accessible = [];
    try {
      accessible = await getAccessibleChats({ uid: ctx.from.id, global: false });
    } catch {
      accessible = [];
    }
    if (!accessible.length) {
      return replyHtml(
        ctx,
        `⛔ У вас нет прав администратора ни в одном чате с ботом.\nВаш ID: <code>${ctx.from.id}</code>\nЕсли вы владелец бота — добавьте этот ID в переменную <code>ADMIN_IDS</code>.`
      );
    }
  }
  const url = `${appUrl}/admin`;
  const keyboard = [[{ text: '🛡️ Открыть панель', web_app: { url } }]];
  if (global) keyboard.push([{ text: '🌐 Открыть в браузере', url }]);
  await replyHtml(
    ctx,
    '🛡️ <b>Панель управления антиспам-ботом</b>\n\nНажмите кнопку — панель откроется прямо в Telegram и автоматически войдёт под вашим аккаунтом.',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

export async function deleteMessagesBatched(api, chatId, ids) {
  let deleted = 0;
  const batchSize = 15;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((id) => tg(api.deleteMessage(chatId, id))));
    deleted += results.filter((r) => r.ok).length;
    if (i + batchSize < ids.length) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return deleted;
}
