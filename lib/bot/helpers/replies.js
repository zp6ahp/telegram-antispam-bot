// @ts-check
import { fullName } from '../../format.js';
import { getChatAdminStatus } from '../../telegram.js';
import { t } from '../../i18n/index.js';
import { resolveCtxLocale, ctxLocale, settingsLocale } from './locale.js';

/** @param {AsbTelegramUser | null | undefined} user @returns {string} */
export function moderatorName(user) {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

/** @param {AsbMessageContext} ctx @param {string} html @param {Record<string, any>} [extra] @returns {Promise<any>} */
export async function replyHtml(ctx, html, extra = {}) {
  try {
    return await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
  } catch (error) {
    const e = /** @type {any} */ (error);
    console.warn('[reply]', e?.description || e?.message);
    return null;
  }
}

/** @param {AsbMessageContext} ctx @param {{ settings?: AsbSettings | null, locale?: string }} [options] @returns {Promise<boolean>} */
export async function ensureAdmin(ctx, { settings = null, locale = '' } = {}) {
  if (!ctx.chat) return false;
  if (ctx.chat.type === 'private') {
    try {
      await ctx.reply(t(locale || ctxLocale(ctx, settings), 'bot.replies.privateOnly'));
    } catch {
      /* ignore */
    }
    return false;
  }
  const resolvedLocale = locale || (settings ? settingsLocale(settings) : await resolveCtxLocale(ctx));
  const status = await getChatAdminStatus(ctx.chat.id, ctx.from.id);
  if (status === 'admin') return true;
  if (status === 'unknown') {
    await replyHtml(ctx, t(resolvedLocale, 'bot.replies.adminCheckFailed'));
    return false;
  }
  await replyHtml(ctx, t(resolvedLocale, 'bot.replies.adminsOnly'));
  return false;
}
