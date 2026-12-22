import { kvSetNX } from '../../store.js';
import { getSettings } from '../../settings-store.js';
import { getWarns } from '../../chatdata.js';
import { logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, formatDateTime, truncate } from '../../format.js';
import { replyHtml, resolveTarget, moderatorName } from '../helpers.js';

export function registerReportCommands(bot) {
  bot.command('report', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') {
      await replyHtml(ctx, 'ℹ️ Команда работает в групповых чатах ответом на сообщение.');
      return;
    }
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте командой /report на сообщение, на которое хотите пожаловаться.');
      return;
    }
    const cdKey = `reportcd:${ctx.chat.id}:${ctx.from.id}`;
    let firstReport = false;
    try {
      firstReport = await kvSetNX(cdKey, '1', 30);
    } catch (error) {
      console.warn('[report] cooldown error:', error?.message || error);
      await replyHtml(ctx, '⚠️ Не удалось обработать жалобу из-за ошибки хранилища. Попробуйте позже.');
      return;
    }
    if (!firstReport) {
      await replyHtml(ctx, '⏳ Подождите немного перед следующей жалобой.');
      return;
    }

    const reasonText = String(ctx.match || '').trim() || 'Без описания';
    const reportedUser = replied.from && !replied.from.is_bot ? replied.from : null;
    const mediaLabel = replied.sticker
      ? '[стикер]'
      : replied.photo
        ? '[фото]'
        : replied.video
          ? '[видео]'
          : replied.document
            ? '[документ]'
            : replied.voice
              ? '[голосовое]'
              : replied.video_note
                ? '[видеокружок]'
                : replied.audio
                  ? '[аудио]'
                  : '[сообщение]';
    const snippet = truncate(replied.text || replied.caption || mediaLabel, 200);
    const settings = await getSettings(ctx.chat.id);
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
      entry: {
        type: 'report',
        ...(reportedUser ? { userId: reportedUser.id, userName: fullName(reportedUser) } : {}),
        reason: truncate(reasonText, 300),
        snippet,
        by: moderatorName(ctx.from),
      },
    });
    await replyHtml(ctx, '✅ Жалоба отправлена администраторам. Спасибо!');
  });

  bot.command('warns', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    const user = target ? target.user : !raw ? ctx.from : null;
    if (!user) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/warns 123456789</code>');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, user.id, settings.warnings.expireDays);
    const who = mention(user);
    if (!warns.length) {
      await replyHtml(ctx, `✅ У ${who} нет активных предупреждений.`);
      return;
    }
    const lines = warns.map(
      (w, i) =>
        `${i + 1}. <b>${formatDateTime(w.at)}</b> — ${escapeHtml(truncate(w.reason || 'Нарушение правил', 200))}`
    );
    await replyHtml(
      ctx,
      `⚠️ <b>Предупреждения ${who}:</b> ${warns.length}/${settings.warnings.max}\n\n${lines.join('\n')}`
    );
  });
}
