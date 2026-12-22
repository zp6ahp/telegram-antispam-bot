import { bumpStats } from '../../chatdata.js';
import { executePunishment, restorePermissions } from '../../moderation.js';
import { escapeHtml, mention, formatDuration, truncate } from '../../format.js';
import {
  replyHtml,
  ensureAdmin,
  resolveTarget,
  parseLeadingDuration,
  logManual,
} from '../helpers.js';

export function registerMuteCommands(bot) {
  bot.command('mute', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const raw = String(ctx.match || '').trim();
    const { durationMs, rest } = parseLeadingDuration(ctx, raw);
    const target = resolveTarget(ctx, rest);
    if (!target) {
      await replyHtml(
        ctx,
        'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/mute 10m</code> (в ответ) или <code>/mute 10m 123456789</code>'
      );
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, '🙃 Нельзя замутить самого себя.');
      return;
    }
    const minutes = durationMs ? Math.max(1, Math.ceil(durationMs / 60000)) : 60;
    const res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, 'mute', minutes);
    const who = mention(target.user);
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось замутить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await bumpStats(ctx.chat.id, { punishments: 1 });
    await replyHtml(
      ctx,
      `🔇 ${who} переведён(а) в мут на ${formatDuration(minutes * 60000)}.${
        target.reasonText ? `\nПричина: ${escapeHtml(truncate(target.reasonText, 300))}` : ''
      }`
    );
    await logManual(ctx, 'mute', target.user, target.reasonText || 'Ручной мут', { minutes });
  });

  bot.command('unmute', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const res = await restorePermissions(ctx.api, ctx.chat.id, target.user.id);
    if (!res.ok) {
      await replyHtml(
        ctx,
        `❌ Не удалось снять ограничения: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`
      );
      return;
    }
    await replyHtml(ctx, `🔊 С ${mention(target.user)} сняты ограничения.`);
    await logManual(ctx, 'unmute', target.user, 'Ручное снятие ограничений');
  });
}
