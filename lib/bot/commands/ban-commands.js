import { getSettings } from '../../settings-store.js';
import { bumpStats } from '../../chatdata.js';
import { tg } from '../../telegram.js';
import { executePunishment, logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.js';
import { resolveCtxLocale, settingsLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerBanCommands(bot) {
  bot.command('ban', (ctx) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (ctx) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (ctx) => handleManualPunish(ctx, 'unban'));
}

async function handleManualPunish(ctx, type) {
  if (!(await ensureAdmin(ctx))) return;
  const earlyLocale = await resolveCtxLocale(ctx);
  const raw = String(ctx.match || '').trim();
  const target = resolveTarget(ctx, raw);
  if (!target) {
    await replyHtml(ctx, t(earlyLocale, 'bot.punish.replyOrId', { type }));
    return;
  }
  if (target.user.id === ctx.from.id) {
    await replyHtml(ctx, t(earlyLocale, 'bot.punish.self'));
    return;
  }
  const settings = await getSettings(ctx.chat.id);
  const locale = settingsLocale(settings);
  const reason = target.reasonText || t(locale, `bot.punish.reason.${type}`);

  let res;
  if (type === 'unban') {
    res = await tg(() => ctx.api.unbanChatMember(ctx.chat.id, target.user.id, { only_if_banned: true }));
  } else {
    res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, type, 0);
    if (res.ok) await bumpStats(ctx.chat.id, { punishments: 1 });
  }
  const who = mention(target.user, locale);
  if (!res.ok) {
    await replyHtml(
      ctx,
      t(locale, 'bot.punish.failed', {
        error: escapeHtml(truncate(res.error || t(locale, 'bot.errors.unknown'), 200)),
      })
    );
    return;
  }
  const suffix = target.reasonText
    ? t(locale, 'bot.punish.reasonSuffix', { reason: escapeHtml(truncate(target.reasonText, 300)) })
    : '';
  await replyHtml(ctx, `${t(locale, `bot.punish.${type}`, { who })}${suffix}`);
  await logEvent({
    api: ctx.api,
    chatId: ctx.chat.id,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: {
      type,
      userId: target.user.id,
      userName: fullName(target.user, locale),
      reason,
      by: moderatorName(ctx.from),
    },
  });
}
