import { fullName } from '../../format.ts';
import { getChatAdminStatus } from '../../telegram.ts';
import { t } from '../../i18n/index.ts';
import { resolveCtxLocale, ctxLocale, settingsLocale } from './locale.ts';

/** @param {AsbTelegramUser | null | undefined} user @returns {string} */
export function moderatorName(user: AsbTelegramUser | null | undefined): string {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

/** @param {AsbMessageContext} ctx @param {string} html @param {Record<string, any>} [extra] @returns {Promise<any>} */
export async function replyHtml(
  ctx: AsbMessageContext,
  html: string,
  extra: Record<string, any> = {}
): Promise<any> {
  try {
    return await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
  } catch (error) {
    const e = (error as any);
    console.warn('[reply]', e?.description || e?.message);
    return null;
  }
}

/** @param {AsbMessageContext} ctx @param {{ settings?: AsbSettings | null, locale?: string }} [options] @returns {Promise<boolean>} */
export async function ensureAdmin(
  ctx: AsbMessageContext,
  { settings = null, locale = '' }: { settings?: AsbSettings | null; locale?: string } = {}
): Promise<boolean> {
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
