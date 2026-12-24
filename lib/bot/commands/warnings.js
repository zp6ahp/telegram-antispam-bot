import { getSettings } from '../../settings-store.js';
import { getWarns, saveWarns, clearWarns } from '../../chatdata.js';
import { warnUser, buildWarnNotice, logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.js';
import { resolveCtxLocale, settingsLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerWarningCommands(bot) {
  bot.command('warn', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    const earlyLocale = await resolveCtxLocale(ctx);
    if (!target) {
      await replyHtml(ctx, t(earlyLocale, 'bot.warn.replyOrId'));
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, t(earlyLocale, 'bot.warn.self'));
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const locale = settingsLocale(settings);
    const reason = target.reasonText || t(locale, 'bot.warn.defaultReason');
    let w;
    try {
      w = await warnUser({
        api: ctx.api,
        chatId: ctx.chat.id,
        settings,
        user: target.user,
        reason,
        by: moderatorName(ctx.from),
        locale,
      });
    } catch (error) {
      await replyHtml(
        ctx,
        t(locale, 'bot.warn.failed', {
          error: escapeHtml(truncate(error?.message || t(locale, 'bot.errors.error'), 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, buildWarnNotice(target.user, reason, w, locale));
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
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

  bot.command('unwarn', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    const locale = await resolveCtxLocale(ctx);
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.replyOrId'));
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.none', { who: mention(target.user, locale) }));
      return;
    }
    warns.pop();
    await saveWarns(ctx.chat.id, target.user.id, warns, settings.warnings.expireDays);
    await replyHtml(
      ctx,
      t(locale, 'bot.warn.unwarn.done', {
        who: mention(target.user, locale),
        count: warns.length,
        max: settings.warnings.max,
      })
    );
  });

  bot.command('resetwarns', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    const locale = await resolveCtxLocale(ctx);
    if (!target) {
      await replyHtml(ctx, t(locale, 'bot.warn.unwarn.replyOrId'));
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, t(locale, 'bot.warn.reset.none', { who: mention(target.user, locale) }));
      return;
    }
    await clearWarns(ctx.chat.id, target.user.id);
    await replyHtml(
      ctx,
      t(locale, 'bot.warn.reset.done', { who: mention(target.user, locale) })
    );
  });
}
