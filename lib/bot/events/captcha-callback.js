import { getSettings } from '../../settings-store.js';
import { handleCaptchaCallback, processExpiredCaptchas } from '../../captcha.js';
import { settingsLocale, userLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

export function registerCaptchaCallback(/** @type {any} */ bot) {
  bot.callbackQuery(/^cap:/, async (/** @type {any} */ ctx) => {
    const message = ctx.callbackQuery.message;
    const chat = message?.chat;
    const user = ctx.callbackQuery.from;
    let locale = userLocale(ctx);
    if (!chat) {
      await ctx.answerCallbackQuery({ text: t(locale, 'bot.captcha.chatNotFound') }).catch(() => {});
      return;
    }
    try {
      const settings = await getSettings(chat.id);
      locale = settingsLocale(settings);
      const res = await handleCaptchaCallback({
        api: ctx.api,
        chatId: chat.id,
        chatTitle: chat.title || '',
        user,
        data: ctx.callbackQuery.data,
        settings,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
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
