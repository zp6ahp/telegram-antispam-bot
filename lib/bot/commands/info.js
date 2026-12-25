import { getConfig } from '../../runtime-config.ts';
import { getSettings, saveSettings } from '../../settings-store.ts';
import { escapeHtml } from '../../format.ts';
import { replyHtml, ensureAdmin, logManual } from '../helpers.js';
import { resolveCtxState, settingsLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerInfoCommands(/** @type {AsbBotRegistrar} */ bot) {
  bot.command('id', async (/** @type {AsbMessageContext} */ ctx) => {
    const { locale } = await resolveCtxState(ctx);
    const lines = [
      t(locale, 'bot.id.chat', { id: ctx.chat.id }),
      t(locale, 'bot.id.you', { id: ctx.from.id }),
    ];
    const replied = ctx.msg?.reply_to_message?.from;
    if (replied) {
      const username = replied.username ? ` (@${escapeHtml(replied.username)})` : '';
      lines.push(t(locale, 'bot.id.replied', { id: replied.id, username }));
    }
    await replyHtml(ctx, lines.join('\n'));
  });

  bot.command('rules', async (/** @type {AsbMessageContext} */ ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const settings = await getSettings(ctx.chat.id);
    const locale = settingsLocale(settings);
    const text = (settings.rules.text || '').trim();
    if (!text) {
      await replyHtml(ctx, t(locale, 'bot.rules.empty'));
      return;
    }
    const { appUrl } = await getConfig();
    const extra = {};
    if (appUrl) {
      extra.reply_markup = {
        inline_keyboard: [
          [{ text: t(locale, 'bot.rules.openPage'), url: `${appUrl}/rules/${ctx.chat.id}` }],
        ],
      };
    }
    await replyHtml(ctx, t(locale, 'bot.rules.title', { text: escapeHtml(text) }), extra);
  });

  bot.command('setrules', async (/** @type {AsbMessageContext} */ ctx) => {
    const { settings, locale } = await resolveCtxState(ctx);
    if (!(await ensureAdmin(ctx, { settings, locale }))) return;
    const text = String(ctx.match || '').trim();
    if (!text) {
      await replyHtml(ctx, t(locale, 'bot.rules.setUsage'));
      return;
    }
    try {
      await saveSettings(ctx.chat.id, { rules: { text } });
    } catch (/** @type {any} */ error) {
      await replyHtml(
        ctx,
        t(locale, 'bot.rules.saveFailed', {
          error: escapeHtml(String(error?.message || error).slice(0, 200)),
        })
      );
      return;
    }
    await replyHtml(ctx, t(locale, 'bot.rules.updated'));
    await logManual(ctx, 'settings', null, t(locale, 'bot.rules.logReason'), {}, settings);
  });
}
