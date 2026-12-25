import type { AsbBotRegistrar, AsbSettings, AsbTelegramUser } from '@/types/domain.ts';
import { getSettings } from '../../settings-store.ts';
import { handleCaptchaCallback, processExpiredCaptchas } from '../../captcha.ts';
import { settingsLocale, userLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

/** @param {AsbBotRegistrar} bot */
export function registerCaptchaCallback(bot: AsbBotRegistrar): void {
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
        user: (user as AsbTelegramUser),
        data: ctx.callbackQuery.data || '',
        settings,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
        /** @type {AsbSettings} */
        const captchaSettings: AsbSettings =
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
