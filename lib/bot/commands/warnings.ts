import type { AsbBotRegistrar, AsbMessageContext, AsbSettings, AsbWarnResult } from '@/types/domain.ts';
import { getWarns, saveWarns, clearWarns } from '../../chatdata.ts';
import { warnUser, buildWarnNotice, logEvent } from '../../moderation.ts';
import { escapeHtml, mention, fullName, truncate } from '../../format.ts';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.ts';
import { resolveCtxState } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';
import { errorMessage } from '../../errors.ts';

export function registerWarningCommands(bot: AsbBotRegistrar) {
  bot.command('warn', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const activeSettings = (settings as AsbSettings);
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.warn.replyOrId'));
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, t(locale, 'bot.warn.self'));
      return;
    }
    const reason = target.reasonText || t(locale, 'bot.warn.defaultReason');
    let w: AsbWarnResult;
    try {
      w = await warnUser({
        api: ctx.api,
        chatId: ctx.chat.id,
        settings: activeSettings,
        user: target.user,
        reason,
        by: moderatorName(ctx.from),
        locale,
      });
    } catch (error) {
      await replyHtml(
        ctx,
        t(locale, 'bot.warn.failed', {
          error: escapeHtml(truncate(errorMessage(error) || t(locale, 'bot.errors.error'), 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, buildWarnNotice(target.user, reason, w, locale));
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings: activeSettings,
      entry: {
        type: w.punished ? 'warn_max' : 'warn',
        userId: target.user.id,
        userName: fullName(target.user, locale),
        reason,
        count: w.count,
        max: w.max,
        by: moderatorName(ctx.from),
        ...(w.punished && w.punishment === 'mute' ? { minutes: w.muteMinutes } : {}),
        ...(w.error ? { error: w.error } : {}),
      },
    });
  });

  bot.command('unwarn', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const activeSettings = (settings as AsbSettings);
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.replyOrId'));
      return;
    }
    const warns = await getWarns(ctx.chat.id, target.user.id, activeSettings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.none', { who: mention(target.user, locale) }));
      return;
    }
    warns.pop();
    await saveWarns(ctx.chat.id, target.user.id, warns, activeSettings.warnings.expireDays);
    await replyHtml(
      ctx,
      t(locale, 'bot.warn.unwarn.done', {
        who: mention(target.user, locale),
        count: warns.length,
        max: activeSettings.warnings.max,
      })
    );
  });

  bot.command('resetwarns', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const activeSettings = (settings as AsbSettings);
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.replyOrId'));
      return;
    }
    const warns = await getWarns(ctx.chat.id, target.user.id, activeSettings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, t(locale, 'bot.warn.reset.none', { who: mention(target.user, locale) }));
      return;
    }
    await clearWarns(ctx.chat.id, target.user.id);
    await replyHtml(ctx, t(locale, 'bot.warn.reset.done', { who: mention(target.user, locale) }));
  });
}
