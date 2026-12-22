import { getSettings } from '../../settings-store.js';
import { getWarns, saveWarns, clearWarns } from '../../chatdata.js';
import { warnUser, buildWarnNotice, logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.js';

export function registerWarningCommands(bot) {
  bot.command('warn', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    if (!target) {
      await replyHtml(
        ctx,
        'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/warn 123456789 причина</code>'
      );
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, '🙃 Нельзя выдать предупреждение самому себе.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const reason = target.reasonText || 'Нарушение правил чата';
    let w;
    try {
      w = await warnUser({
        api: ctx.api,
        chatId: ctx.chat.id,
        settings,
        user: target.user,
        reason,
        by: moderatorName(ctx.from),
      });
    } catch (error) {
      await replyHtml(
        ctx,
        `❌ Не удалось выдать предупреждение: ${escapeHtml(truncate(error?.message || 'ошибка', 200))}`
      );
      return;
    }
    await replyHtml(ctx, buildWarnNotice(target.user, reason, w));
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
      entry: {
        type: w.punished ? 'warn_max' : 'warn',
        userId: target.user.id,
        userName: fullName(target.user),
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
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, `ℹ️ У ${mention(target.user)} нет активных предупреждений.`);
      return;
    }
    warns.pop();
    await saveWarns(ctx.chat.id, target.user.id, warns, settings.warnings.expireDays);
    await replyHtml(
      ctx,
      `✅ Снято последнее предупреждение с ${mention(target.user)}. Осталось: ${warns.length}/${settings.warnings.max}.`
    );
  });

  bot.command('resetwarns', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, `ℹ️ У ${mention(target.user)} нет предупреждений.`);
      return;
    }
    await clearWarns(ctx.chat.id, target.user.id);
    await replyHtml(ctx, `✅ Все предупреждения сняты с ${mention(target.user)}.`);
  });
}
