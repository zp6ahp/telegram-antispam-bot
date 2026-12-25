import { bumpStats } from '../../chatdata.js';
import { tg } from '../../telegram.js';
import { executePunishment, logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.js';
import { resolveCtxState } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerBanCommands(/** @type {AsbBotRegistrar} */ bot) {
  bot.command('ban', (/** @type {AsbMessageContext} */ ctx) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (/** @type {AsbMessageContext} */ ctx) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (/** @type {AsbMessageContext} */ ctx) => handleManualPunish(ctx, 'unban'));
}

/** @param {AsbMessageContext} ctx @param {string} type @returns {Promise<void>} */
async function handleManualPunish(ctx, type) {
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
