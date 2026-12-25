import type { AsbBotRegistrar, AsbMessageContext } from '@/types/domain.ts';
import { bumpStats } from '../../chatdata.ts';
import { tg } from '../../telegram.ts';
import { executePunishment, logEvent } from '../../moderation.ts';
import { escapeHtml, mention, fullName, truncate } from '../../format.ts';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.ts';
import { resolveCtxState } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

export function registerBanCommands(bot: AsbBotRegistrar) {
  bot.command('ban', (ctx: AsbMessageContext) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (ctx: AsbMessageContext) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (ctx: AsbMessageContext) => handleManualPunish(ctx, 'unban'));
}

/** @param {AsbMessageContext} ctx @param {string} type @returns {Promise<void>} */
async function handleManualPunish(ctx: AsbMessageContext, type: string): Promise<void> {
  const { settings, locale } = await resolveCtxState(ctx);
  if (!(await ensureAdmin(ctx, { settings, locale }))) return;
  const raw = String(ctx.match || '').trim();
  const target = resolveTarget(ctx, raw);
  if (!target) {
    await replyHtml(ctx, t(locale, 'bot.punish.replyOrId', { type }));
    return;
  }
  if (target.user.id === ctx.from.id) {
    await replyHtml(ctx, t(locale, 'bot.punish.self'));
    return;
  }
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
