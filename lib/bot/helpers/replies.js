import { fullName } from '../../format.js';
import { getChatAdminStatus } from '../../telegram.js';
import { t } from '../../i18n/index.js';
import { resolveCtxLocale, ctxLocale } from './locale.js';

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
      await ctx.reply(t(ctxLocale(ctx), 'bot.replies.privateOnly'));
    } catch {
      /* ignore */
    }
    return false;
  }
  const locale = await resolveCtxLocale(ctx);
  const status = await getChatAdminStatus(ctx.chat.id, ctx.from.id);
  if (status === 'admin') return true;
  if (status === 'unknown') {
    await replyHtml(ctx, t(locale, 'bot.replies.adminCheckFailed'));
    return false;
  }
  await replyHtml(ctx, t(locale, 'bot.replies.adminsOnly'));
  return false;
}
