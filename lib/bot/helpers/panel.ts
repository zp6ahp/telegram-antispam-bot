import { getConfig } from '../../runtime-config.ts';
import { getAccessibleChats } from '../../auth.ts';
import { isGlobalAdmin } from '../../telegram.ts';
import { replyHtml } from './replies.ts';
import { resolveCtxLocale } from './locale.ts';
import { t } from '../../i18n/index.ts';

/** @param {AsbMessageContext} ctx @param {{ locale?: string }} [options] @returns {Promise<any>} */
export async function openChatPanel(
  ctx: AsbMessageContext,
  { locale = '' }: { locale?: string } = {}
): Promise<any> {
  const resolvedLocale = locale || (await resolveCtxLocale(ctx));
  const { appUrl } = await getConfig();
  if (!appUrl) return replyHtml(ctx, t(resolvedLocale, 'bot.panel.noAppUrl'));
  const username = ctx.me?.username;
  if (!username) {
    return replyHtml(ctx, t(resolvedLocale, 'bot.panel.noUsername'));
  }
  const startUrl = `https://t.me/${username}?start=admin`;
  await replyHtml(ctx, t(resolvedLocale, 'bot.panel.settingsOpened'), {
    reply_markup: {
      inline_keyboard: [[{ text: t(resolvedLocale, 'bot.panel.openSettings'), url: startUrl }]],
    },
  });
}

/** @param {AsbMessageContext} ctx @param {{ locale?: string }} [options] @returns {Promise<any>} */
export async function openAdminPanelPrivate(
  ctx: AsbMessageContext,
  { locale = '' }: { locale?: string } = {}
): Promise<any> {
  const resolvedLocale = locale || (await resolveCtxLocale(ctx));
  const { appUrl } = await getConfig();
  if (!appUrl) return replyHtml(ctx, t(resolvedLocale, 'bot.panel.noAppUrlPrivate'));
  const global = await isGlobalAdmin(ctx.from.id);
  if (!global) {
    let accessible = [];
    try {
      accessible = await getAccessibleChats({ uid: ctx.from.id, global: false });
    } catch {
      accessible = [];
    }
    if (!accessible.length) {
      return replyHtml(ctx, t(resolvedLocale, 'bot.panel.noAccess', { id: ctx.from.id }));
    }
  }
  const url = `${appUrl}/admin`;
  /** @type {any[]} */
  const keyboard: any[] = [[{ text: t(resolvedLocale, 'bot.panel.openPanel'), web_app: { url } }]];
  if (global) keyboard.push([{ text: t(resolvedLocale, 'bot.panel.openBrowser'), url }]);
  await replyHtml(ctx, t(resolvedLocale, 'bot.panel.welcomeMessage'), {
    reply_markup: { inline_keyboard: keyboard },
  });
}
