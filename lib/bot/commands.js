import { getConfig } from '../runtime-config.js';
import { getJSON, setJSON } from '../store.js';
import { getSettings, saveSettings } from '../settings-store.js';
import { getWarns, saveWarns, clearWarns, bumpStats } from '../chatdata.js';
import { tg, isGlobalAdmin } from '../telegram.js';
import { executePunishment, restorePermissions, warnUser, buildWarnNotice, logEvent } from '../moderation.js';
import { escapeHtml, mention, fullName, parseDuration, formatDuration, formatDateTime, truncate } from '../format.js';
import {
  replyHtml,
  ensureAdmin,
  resolveTarget,
  parseLeadingDuration,
  moderatorName,
  logManual,
  openChatPanel,
  openAdminPanelPrivate,
  deleteMessagesBatched,
} from './helpers.js';

const HELP_TEXT = `🛡️ <b>Антиспам-бот</b> — помогает поддерживать порядок в чате.

<b>Команды для всех:</b>
/rules — правила чата
/report — пожаловаться на сообщение (ответом на него)
/warns — предупреждения пользователя
/id — ID чата и пользователя

<b>Команды для администраторов чата:</b>
/ban, /unban, /kick — бан, разбан, исключение
/mute [время] — мут (например <code>10m</code>, <code>2h</code>, <code>1d</code>)
/unmute — снять мут
/warn [причина], /unwarn, /resetwarns — предупреждения
/purge — удалить сообщения от указанного до команды (до 100 шт.)
/del — удалить сообщение (ответом)
/pin, /unpin — закрепить / открепить
/setrules &lt;текст&gt; — задать правила чата
/settings — открыть панель настроек

<b>Владельцу бота:</b>
/admin — веб-панель управления (в личном чате с ботом)`;

export function registerCommands(bot) {
  const sendHelp = async (ctx) => {
    const isPrivate = ctx.chat?.type === 'private';
    if (isPrivate && String(ctx.match || '').trim() === 'admin') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    let text = HELP_TEXT;
    if (isPrivate) {
      text += `\n\n👤 Ваш ID: <code>${ctx.from.id}</code>`;
      text += (await isGlobalAdmin(ctx.from.id))
        ? '\n🛡️ Вы администратор бота — откройте панель командой /admin.'
        : '\n🛡️ Если вы администратор чата с ботом — откройте панель командой /admin.';
    }
    await replyHtml(ctx, text);
  };
  bot.command('start', sendHelp);
  bot.command('help', sendHelp);

  bot.command('admin', async (ctx) => {
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });

  bot.command('settings', async (ctx) => {
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });
  bot.command('panel', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });

  bot.command('id', async (ctx) => {
    const lines = [
      `🆔 ID этого чата: <code>${ctx.chat.id}</code>`,
      `👤 Ваш ID: <code>${ctx.from.id}</code>`,
    ];
    const replied = ctx.msg?.reply_to_message?.from;
    if (replied) {
      lines.push(
        `👤 ID пользователя в ответе: <code>${replied.id}</code>${
          replied.username ? ` (@${escapeHtml(replied.username)})` : ''
        }`
      );
    }
    await replyHtml(ctx, lines.join('\n'));
  });

  bot.command('rules', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const settings = await getSettings(ctx.chat.id);
    const text = (settings.rules.text || '').trim();
    if (!text) {
      await replyHtml(ctx, '📜 Правила чата пока не заданы.');
      return;
    }
    const { appUrl } = await getConfig();
    const extra = {};
    if (appUrl) {
      extra.reply_markup = {
        inline_keyboard: [[{ text: '📜 Открыть страницу правил', url: `${appUrl}/rules/${ctx.chat.id}` }]],
      };
    }
    await replyHtml(ctx, `📜 <b>Правила чата</b>\n\n${escapeHtml(text)}`, extra);
  });

  bot.command('setrules', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const text = String(ctx.match || '').trim();
    if (!text) {
      await replyHtml(
        ctx,
        '✏️ Напишите текст правил после команды:\n<code>/setrules 1. Будьте вежливы...</code>\n\nТакже правила можно изменить в веб-панели (/settings).'
      );
      return;
    }
    await saveSettings(ctx.chat.id, { rules: { text } });
    await replyHtml(ctx, '✅ Правила чата обновлены.');
    await logManual(ctx, 'settings', null, 'Обновлены правила чата');
  });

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
    if (await getJSON(cdKey, null)) {
      await replyHtml(ctx, '⏳ Подождите немного перед следующей жалобой.');
      return;
    }
    await setJSON(cdKey, 1, 30);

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
    const w = await warnUser({
      api: ctx.api,
      chatId: ctx.chat.id,
      settings,
      user: target.user,
      reason,
      by: moderatorName(ctx.from),
    });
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

  bot.command('ban', (ctx) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (ctx) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (ctx) => handleManualPunish(ctx, 'unban'));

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

  bot.command('purge', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, с которого начать удаление, и отправьте /purge.');
      return;
    }
    const start = replied.message_id;
    const end = ctx.msg.message_id;
    if (end - start < 1) return;
    if (end - start > 100) {
      await replyHtml(ctx, `⚠️ Слишком большой диапазон (${end - start} сообщений). Максимум — 100.`);
      return;
    }
    const ids = [];
    for (let id = start; id <= end; id++) ids.push(id);
    const deleted = await deleteMessagesBatched(ctx.api, ctx.chat.id, ids);
    if (deleted === 0) {
      await replyHtml(ctx, '❌ Не удалось удалить сообщения (возможно, они старше 48 часов или у бота нет прав).');
    }
    await logManual(ctx, 'manual_delete', null, `Очищено сообщений: ${deleted}`);
  });

  bot.command('del', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно удалить.');
      return;
    }
    await deleteMessagesBatched(ctx.api, ctx.chat.id, [replied.message_id, ctx.msg.message_id]);
    await logManual(ctx, 'manual_delete', null, 'Удалено сообщение');
  });

  bot.command('pin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно закрепить.');
      return;
    }
    const res = await tg(ctx.api.pinChatMessage(ctx.chat.id, replied.message_id, { disable_notification: true }));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось закрепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение закреплено.');
  });

  bot.command('unpin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    const res = replied
      ? await tg(ctx.api.unpinChatMessage(ctx.chat.id, replied.message_id))
      : await tg(ctx.api.unpinChatMessage(ctx.chat.id));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось открепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение откреплено.');
  });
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
    res = await tg(ctx.api.unbanChatMember(ctx.chat.id, target.user.id, { only_if_banned: true }));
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
