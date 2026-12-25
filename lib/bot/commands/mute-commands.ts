import type { AsbBotRegistrar, AsbMessageContext } from '@/types/domain.ts';
import { bumpStats } from '../../chatdata.ts';
import { executePunishment, restorePermissions } from '../../moderation.ts';
import { escapeHtml, mention, formatDuration, truncate } from '../../format.ts';
import {
  replyHtml,
  ensureAdmin,
  resolveTarget,
  parseLeadingDuration,
  logManual,
} from '../helpers.ts';
import { resolveCtxState } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

export function registerMuteCommands(bot: AsbBotRegistrar) {
  bot.command('mute', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const raw = String(ctx.match || '').trim();
    const { durationMs, rest } = parseLeadingDuration(ctx, raw);
    const target = resolveTarget(ctx, rest);
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.mute.usage'));
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, t(locale, 'bot.mute.self'));
      return;
    }
    const minutes = durationMs ? Math.max(1, Math.ceil(durationMs / 60000)) : 60;
    const res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, 'mute', minutes);
    const who = mention(target.user, locale);
    if (!res.ok) {
      await replyHtml(
        ctx,
        t(locale, 'bot.mute.failed', {
          error: escapeHtml(truncate(res.error || t(locale, 'bot.errors.unknown'), 200)),
        })
      );
      return;
    }
    await bumpStats(ctx.chat.id, { punishments: 1 });
    const reasonPart = target.reasonText
      ? t(locale, 'bot.punish.reasonSuffix', { reason: escapeHtml(truncate(target.reasonText, 300)) })
      : '';
    await replyHtml(
      ctx,
      t(locale, 'bot.mute.done', {
        who,
        duration: formatDuration(minutes * 60000, locale),
        reasonPart,
      })
    );
    await logManual(
      ctx,
      'mute',
      target.user,
      target.reasonText || t(locale, 'bot.mute.logReason'),
      { minutes },
      settings
    );
  });

  bot.command('unmute', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.unmute.replyOrId'));
      return;
    }
    const res = await restorePermissions(ctx.api, ctx.chat.id, target.user.id);
    if (!res.ok) {
      await replyHtml(
        ctx,
        t(locale, 'bot.unmute.failed', {
          error: escapeHtml(truncate(res.error || t(locale, 'bot.errors.unknown'), 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, t(locale, 'bot.unmute.done', { who: mention(target.user, locale) }));
    await logManual(ctx, 'unmute', target.user, t(locale, 'bot.unmute.logReason'), {}, settings);
  });
}
