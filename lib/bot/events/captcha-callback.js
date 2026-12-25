import { getSettings } from '../../settings-store.js';
import { handleCaptchaCallback, processExpiredCaptchas } from '../../captcha.js';
import { settingsLocale, userLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

/** @param {AsbBotRegistrar} bot */
export function registerCaptchaCallback(bot) {
  bot.callbackQuery(/^cap:/, async (ctx) => {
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
        user: /** @type {AsbTelegramUser} */ (user),
        data: ctx.callbackQuery.data || '',
        settings,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
        /** @type {AsbSettings} */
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
