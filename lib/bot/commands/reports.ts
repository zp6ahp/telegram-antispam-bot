import type { AsbBotRegistrar, AsbMessageContext, AsbTelegramMessage } from '@/types/domain.ts';
import { kvSetNX } from '../../store.ts';
import { getSettings } from '../../settings-store.ts';
import { getWarns } from '../../chatdata.ts';
import { logEvent } from '../../moderation.ts';
import { escapeHtml, mention, fullName, formatDateTime, truncate } from '../../format.ts';
import { replyHtml, resolveTarget, moderatorName } from '../helpers.ts';
import { resolveCtxState, settingsLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';
import { errorMessage } from '../../errors.ts';

/** @param {AsbTelegramMessage} replied @param {string} locale @returns {string} */
function mediaLabel(replied: AsbTelegramMessage, locale: string): string {
  if (replied.sticker) return t(locale, 'bot.media.sticker');
  if (replied.photo) return t(locale, 'bot.media.photo');
  if (replied.video) return t(locale, 'bot.media.video');
  if (replied.document) return t(locale, 'bot.media.document');
  if (replied.voice) return t(locale, 'bot.media.voice');
  if (replied.video_note) return t(locale, 'bot.media.videoNote');
  if (replied.audio) return t(locale, 'bot.media.audio');
  return t(locale, 'bot.media.message');
}

export function registerReportCommands(bot: AsbBotRegistrar) {
  bot.command('report', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!ctx.chat || ctx.chat.type === 'private') {
      await replyHtml(ctx, t(locale, 'bot.report.private'));
      return;
    }
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, t(locale, 'bot.report.replyRequired'));
      return;
    }
    const cdKey = `reportcd:${ctx.chat.id}:${ctx.from.id}`;
    let firstReport = false;
    try {
      firstReport = await kvSetNX(cdKey, '1', 30);
    } catch (error) {
      console.warn('[report] cooldown error:', errorMessage(error));
      await replyHtml(ctx, t(locale, 'bot.report.storageError'));
      return;
    }
    if (!firstReport) {
      await replyHtml(ctx, t(locale, 'bot.report.cooldown'));
      return;
    }

    const reportLocale = settingsLocale(settings);
    const reasonText = String(ctx.match || '').trim() || t(reportLocale, 'bot.report.noReason');
    const reportedUser = replied.from && !replied.from.is_bot ? replied.from : null;
    const snippet = truncate(replied.text || replied.caption || mediaLabel(replied, reportLocale), 200);
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
      entry: {
        type: 'report',
        ...(reportedUser ? { userId: reportedUser.id, userName: fullName(reportedUser, reportLocale) } : {}),
        reason: truncate(reasonText, 300),
        snippet,
        by: moderatorName(ctx.from),
      },
    });
    await replyHtml(ctx, t(reportLocale, 'bot.report.sent'));
  });

  bot.command('warns', async (ctx: AsbMessageContext) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const settings = await getSettings(ctx.chat.id);
    const locale = settingsLocale(settings);
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    const user = target ? target.user : !raw ? ctx.from : null;
    if (!user) {
      await replyHtml(ctx, t(locale, 'bot.warns.replyOrId'));
      return;
    }
    const warns = await getWarns(ctx.chat.id, user.id, settings.warnings.expireDays);
    const who = mention(user, locale);
    if (!warns.length) {
      await replyHtml(ctx, t(locale, 'bot.warns.none', { who }));
      return;
    }
    const lines = warns.map((w, i) =>
      t(locale, 'bot.warns.listLine', {
        n: i + 1,
        time: formatDateTime(w.at, { locale }),
        reason: escapeHtml(truncate(w.reason || t(locale, 'bot.warns.defaultReason'), 200)),
      })
    );
    await replyHtml(
      ctx,
      t(locale, 'bot.warns.listTitle', {
        who,
        count: warns.length,
        max: settings.warnings.max,
        lines: lines.join('\n'),
      })
    );
  });
}
