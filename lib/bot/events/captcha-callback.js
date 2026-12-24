import { getSettings } from '../../settings-store.js';
import { handleCaptchaCallback, processExpiredCaptchas } from '../../captcha.js';
import { resolveCtxLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerCaptchaCallback(bot) {
  bot.callbackQuery(/^cap:/, async (ctx) => {
    const locale = await resolveCtxLocale(ctx);
    const message = ctx.callbackQuery.message;
    const chat = message?.chat;
    const user = ctx.callbackQuery.from;
    if (!chat) {
      await ctx.answerCallbackQuery({ text: t(locale, 'bot.captcha.chatNotFound') }).catch(() => {});
      return;
    }
    try {
      const res = await handleCaptchaCallback({
        api: ctx.api,
        chatId: chat.id,
        chatTitle: chat.title || '',
        user,
        data: ctx.callbackQuery.data,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
        const settings = await getSettings(chat.id);
        const captchaSettings =
          settings.enabled && settings.captcha?.enabled
            ? settings
            : { ...settings, captcha: { ...(settings.captcha || {}), failAction: 'none' } };
        await processExpiredCaptchas({
          api: ctx.api,
          chatId: chat.id,
          chatTitle: chat.title || '',
          settings: captchaSettings,
        });
      }
    } catch (error) {
      console.error('[captcha callback]', error);
      await ctx
        .answerCallbackQuery({ text: t(locale, 'bot.captcha.callbackError') })
        .catch(() => {});
    }
  });
}
