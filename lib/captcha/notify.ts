import { tg } from '../telegram.ts';
import { getSettings } from '../settings-store.ts';
import { logEvent } from '../moderation.ts';
import { escapeHtml, mention, truncate } from '../format.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';

/** Уведомляет администраторов чата о невозможности применить действие капчи. */
/**
 * @param {{ api: AsbTelegramApi, chatId: any, chatTitle: string, settings: AsbSettings | null | undefined, userId: any, rec: AsbCaptchaRecord, failAction: string, error?: any, fallbackNote?: string, locale?: string }} input
 * @returns {Promise<void>}
 */
export async function notifyGivingUp({
  api,
  chatId,
  chatTitle,
  settings,
  userId,
  rec,
  failAction,
  error,
  fallbackNote,
}: {
  api: AsbTelegramApi;
  chatId: any;
  chatTitle: string;
  settings: AsbSettings | null | undefined;
  userId: any;
  rec: AsbCaptchaRecord;
  failAction: string;
  error?: any;
  fallbackNote?: string;
  locale?: string;
}): Promise<void> {
  let freshSettings: AsbSettings | null | undefined = settings;
  try {
    freshSettings = (await getSettings(chatId)) || settings;
    const locale = settingsLocale(freshSettings);
    const finalReason =
      failAction === 'none'
        ? t(locale, 'bot.captcha.givingUpNone')
        : t(locale, 'bot.captcha.givingUpAction', { action: failAction });
    const localizedReason = fallbackNote ? `${finalReason}. ${fallbackNote}` : finalReason;
    await logEvent({
      api,
      chatId,
      chatTitle,
      settings: freshSettings,
      entry: {
        type: 'captcha_fail',
        userId,
        userName: rec.name || `ID ${userId}`,
        reason: localizedReason,
        error: String(error || 'unknown').slice(0, 300),
      },
    });
  } catch {
    /* ignore notification failure */
  }
  const locale = settingsLocale(freshSettings);
  const finalBase =
    failAction === 'none'
      ? t(locale, 'bot.captcha.givingUpNone')
      : t(locale, 'bot.captcha.givingUpAction', { action: failAction });
  const finalReason = fallbackNote ? `${finalBase}. ${fallbackNote}` : finalBase;
  // Если лог-канал не настроен, уведомляем чат отдельным сообщением.
  if (!freshSettings?.logChannelId) {
    try {
      const html = [
        t(locale, 'bot.captcha.notifyTitle'),
        t(locale, 'bot.captcha.notifyUser', {
          who: mention({ id: userId, first_name: rec.name || `ID ${userId}` }, locale),
        }),
        t(locale, 'bot.captcha.notifyReason', { reason: escapeHtml(truncate(finalReason, 300)) }),
        ...(error
          ? [t(locale, 'bot.captcha.notifyError', { error: escapeHtml(truncate(String(error), 200)) })]
          : []),
      ].join('\n');
      const res = await tg(() =>
        api.sendMessage(chatId, html, {
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        })
      );
      if (!res.ok) console.warn('[captcha] admin notification failed:', chatId, res.error);
    } catch (notifyError) {
      const e = notifyError as { message?: string } | null | undefined;
      console.warn('[captcha] admin notification failed:', chatId, e?.message || notifyError);
    }
  }
}
