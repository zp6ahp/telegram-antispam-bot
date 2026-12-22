import { getSettings } from '../../settings-store.js';
import { bumpStats } from '../../chatdata.js';
import { tg } from '../../telegram.js';
import { executePunishment, logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, resolveTarget, moderatorName } from '../helpers.js';

export function registerBanCommands(bot) {
  bot.command('ban', (ctx) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (ctx) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (ctx) => handleManualPunish(ctx, 'unban'));
}

async function handleManualPunish(ctx, type) {
  if (!(await ensureAdmin(ctx))) return;
  const raw = String(ctx.match || '').trim();
  const target = resolveTarget(ctx, raw);
  if (!target) {
    await replyHtml(
      ctx,
      `ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/${type} 123456789 причина</code>`
    );
    return;
  }
  if (target.user.id === ctx.from.id) {
    await replyHtml(ctx, '🙃 Нельзя применить команду к самому себе.');
    return;
  }
  const settings = await getSettings(ctx.chat.id);
  const defaultReasons = { ban: 'Ручной бан', kick: 'Ручное исключение', unban: 'Ручной разбан' };
  const reason = target.reasonText || defaultReasons[type];

  let res;
  if (type === 'unban') {
    res = await tg(() => ctx.api.unbanChatMember(ctx.chat.id, target.user.id, { only_if_banned: true }));
  } else {
    res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, type, 0);
    if (res.ok) await bumpStats(ctx.chat.id, { punishments: 1 });
  }
  const who = mention(target.user);
  if (!res.ok) {
    await replyHtml(
      ctx,
      `❌ Не удалось выполнить действие: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`
    );
    return;
  }
  const messages = {
    ban: `🚫 ${who} забанен(а).`,
    kick: `👟 ${who} исключён(а) из чата.`,
    unban: `✅ ${who} разбанен(а).`,
  };
  const suffix = target.reasonText ? `\nПричина: ${escapeHtml(truncate(target.reasonText, 300))}` : '';
  await replyHtml(ctx, `${messages[type]}${suffix}`);
  await logEvent({
    api: ctx.api,
    chatId: ctx.chat.id,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: { type, userId: target.user.id, userName: fullName(target.user), reason, by: moderatorName(ctx.from) },
  });
}
