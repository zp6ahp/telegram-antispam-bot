import { getConfig } from '../../runtime-config.js';
import { getJSON, setJSON } from '../../store.js';
import { getSettings, saveSettings } from '../../settings-store.js';
import { getWarns } from '../../chatdata.js';
import { isGlobalAdmin } from '../../telegram.js';
import { logEvent } from '../../moderation.js';
import { escapeHtml, mention, fullName, formatDateTime, truncate } from '../../format.js';
import {
  replyHtml,
  ensureAdmin,
  resolveTarget,
  moderatorName,
  logManual,
  openChatPanel,
  openAdminPanelPrivate,
} from '../helpers.js';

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

export function registerGeneralCommands(bot) {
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
}
