import { DEFAULT_LOCALE } from '../../lib/i18n/index.js';
import { applyWebhook, getWebhookStatus, sanitizeTelegramError } from '../webhook-setup.js';

/**
 * Пытается применить вебхук после сохранения настроек (если есть токен) и возвращает
 * результат применения + актуальный статус вебхука. Ошибки не бросает.
 */
export async function syncWebhookAfterSave(freshConfig, { skipWebhook = false, locale = DEFAULT_LOCALE } = {}) {
  let webhookResult = null;
  if (freshConfig.botToken && !skipWebhook) {
    try {
      const r = await applyWebhook({ locale });
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (err) {
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        message: sanitizeTelegramError(err, freshConfig.botToken, locale),
      };
    }
  }
  const webhook = webhookResult
    ? webhookResult.ok
      ? {
          ok: true,
          expectedUrl: webhookResult.webhookUrl,
          connected: true,
          info: webhookResult.webhook,
          hasSecret: Boolean(freshConfig.webhookSecret),
        }
      : { ok: false, message: webhookResult.message, skipped: webhookResult.skipped }
    : await getWebhookStatus(locale);
  return { webhookResult, webhook };
}
