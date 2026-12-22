import { isGlobalAdmin } from '../../telegram.js';
import { replyHtml, ensureAdmin, openChatPanel, openAdminPanelPrivate } from '../helpers.js';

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

export function registerHelpCommands(bot) {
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
}
