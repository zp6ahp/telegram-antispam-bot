import type { AsbMessageContext, AsbSettings, AsbTelegramUser } from '@/types/domain.ts';
import { fullName } from '../../format.ts';
import { getChatAdminStatus } from '../../telegram.ts';
import { t } from '../../i18n/index.ts';
import { resolveCtxLocale, ctxLocale, settingsLocale } from './locale.ts';
import { errorMessage } from '../../errors.ts';
import { scheduleBotMessageCleanup } from '../../bot-cleanup.ts';
import { logger } from '../../logger.ts';
export function moderatorName(user: AsbTelegramUser | null | undefined): string {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

export async function replyHtml(
  ctx: AsbMessageContext,
  html: string,
  extra: Record<string, unknown> = {}
): Promise<unknown> {
  try {
    const sent = await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
    if ((ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') && sent?.message_id) {
      await scheduleBotMessageCleanup({
        chatId: ctx.chat.id,
        messageId: sent.message_id,
        source: 'general',
      });
    }
    return sent;
  } catch (error) {
    logger.warn('[reply]', errorMessage(error));
    return null;
  }
}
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
