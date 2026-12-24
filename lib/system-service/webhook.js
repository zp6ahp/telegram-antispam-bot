import { applyWebhook, getWebhookStatus, sanitizeTelegramError } from '../webhook-setup.js';

/**
 * Пытается применить вебхук после сохранения настроек (если есть токен) и возвращает
 * результат применения + актуальный статус вебхука. Ошибки возвращаются кодами (code/params),
 * локализация выполняется на границе API. Ошибки не бросает.
 */
export async function syncWebhookAfterSave(freshConfig, { skipWebhook = false } = {}) {
  let webhookResult = null;
  if (freshConfig.botToken && !skipWebhook) {
    try {
      const r = await applyWebhook();
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (err) {
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        ...(err?.code
          ? { code: err.code, params: err.params }
          : { message: sanitizeTelegramError(err, freshConfig.botToken) }),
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
      : {
          ok: false,
          skipped: webhookResult.skipped,
          ...(webhookResult.code
            ? { code: webhookResult.code, params: webhookResult.params }
            : { message: webhookResult.message }),
        }
    : await getWebhookStatus();
  return { webhookResult, webhook };
}
