import { isGlobalAdmin } from '../../telegram.js';
import { replyHtml, ensureAdmin, openChatPanel, openAdminPanelPrivate } from '../helpers.js';
import { resolveCtxLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerHelpCommands(bot) {
  const sendHelp = async (ctx) => {
    const locale = await resolveCtxLocale(ctx);
    const isPrivate = ctx.chat?.type === 'private';
    if (isPrivate && String(ctx.match || '').trim() === 'admin') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    let text = t(locale, 'bot.help.text');
    if (isPrivate) {
      text += `\n\n${t(locale, 'bot.help.yourId', { id: ctx.from.id })}`;
      text += (await isGlobalAdmin(ctx.from.id))
        ? `\n${t(locale, 'bot.help.adminBot')}`
        : `\n${t(locale, 'bot.help.adminChat')}`;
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
