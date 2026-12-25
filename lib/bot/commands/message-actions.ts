import type { AsbBotRegistrar, AsbMessageContext } from '@/types/domain.ts';
import { tg } from '../../telegram.ts';
import { escapeHtml, truncate } from '../../format.ts';
import { replyHtml, ensureAdmin, logManual, deleteMessagesBatched } from '../helpers.ts';
import { resolveCtxState } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

export function registerMessageActionCommands(bot: AsbBotRegistrar) {
  bot.command('purge', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, t(locale, 'bot.purge.usage'));
      return;
    }
    const start = replied.message_id;
    const end = ctx.msg.message_id;
    if (end - start < 1) return;
    if (end - start >= 100) {
      await replyHtml(ctx, t(locale, 'bot.purge.tooBig', { count: end - start + 1 }));
      return;
    }
    const ids = [];
    for (let id = start; id <= end; id++) ids.push(id);
    const deleted = await deleteMessagesBatched(ctx.api, ctx.chat.id, ids);
    if (deleted === 0) {
      await replyHtml(ctx, t(locale, 'bot.purge.failed'));
    }
    await logManual(
      ctx,
      'manual_delete',
      null,
      t(locale, 'bot.purge.logReason', { count: deleted }),
      {},
      settings
    );
  });

  bot.command('del', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, t(locale, 'bot.del.usage'));
      return;
    }
    await deleteMessagesBatched(ctx.api, ctx.chat.id, [replied.message_id, ctx.msg.message_id]);
    await logManual(ctx, 'manual_delete', null, t(locale, 'bot.del.logReason'), {}, settings);
  });

  bot.command('pin', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, t(locale, 'bot.pin.usage'));
      return;
    }
    const res = await tg(() => ctx.api.pinChatMessage(ctx.chat.id, replied.message_id, { disable_notification: true }));
    if (!res.ok) {
      await replyHtml(
        ctx,
        t(locale, 'bot.pin.failed', {
          error: escapeHtml(truncate(res.error || t(locale, 'bot.errors.unknown'), 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, t(locale, 'bot.pin.done'));
  });

  bot.command('unpin', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const replied = ctx.msg?.reply_to_message;
    const res = replied
      ? await tg(() => ctx.api.unpinChatMessage(ctx.chat.id, replied.message_id))
      : await tg(() => ctx.api.unpinChatMessage(ctx.chat.id));
    if (!res.ok) {
      await replyHtml(
        ctx,
        t(locale, 'bot.unpin.failed', {
          error: escapeHtml(truncate(res.error || t(locale, 'bot.errors.unknown'), 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, t(locale, 'bot.unpin.done'));
  });
}
