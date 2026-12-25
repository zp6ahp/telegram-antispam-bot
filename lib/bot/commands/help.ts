import type { AsbBotRegistrar, AsbMessageContext } from '@/types/domain.ts';
import { isGlobalAdmin } from '../../telegram.ts';
import { replyHtml, ensureAdmin, openChatPanel, openAdminPanelPrivate } from '../helpers.ts';
import { resolveCtxState } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

export function registerHelpCommands(bot: AsbBotRegistrar) {
  const sendHelp = async (ctx: AsbMessageContext) => {
    const { locale } = await resolveCtxState(ctx);
    const isPrivate = ctx.chat?.type === 'private';
    if (isPrivate && String(ctx.match || '').trim() === 'admin') {
      await openAdminPanelPrivate(ctx, { locale });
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

  bot.command('admin', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx, { locale });
      return;
    }
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    await openChatPanel(ctx, { locale });
  });

  bot.command('settings', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx, { locale });
      return;
    }
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    await openChatPanel(ctx, { locale });
  });
  bot.command('panel', async (ctx: AsbMessageContext) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    await openChatPanel(ctx, { locale });
  });
}
