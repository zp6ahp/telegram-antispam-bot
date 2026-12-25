import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { applyWebhook, getWebhookStatus, sanitizeTelegramError, type WebhookStatus, type WebhookStatusInfo } from '../webhook-setup.ts';

export type WebhookSyncResult =
  | { ok: true; webhookUrl: string; webhook: WebhookStatusInfo | null }
  | { ok: false; skipped: boolean; code?: string; params?: Record<string, unknown>; message?: string };

/**
 * Пытается применить вебхук после сохранения настроек (если есть токен) и возвращает
 * результат применения + актуальный статус вебхука. Ошибки возвращаются кодами (code/params),
 * локализация выполняется на границе API. Ошибки не бросает.
 */
export async function syncWebhookAfterSave(
  freshConfig: AsbRuntimeConfig,
  { skipWebhook = false }: { skipWebhook?: boolean } = {}
): Promise<{ webhookResult: WebhookSyncResult | null; webhook: WebhookStatus }> {
  let webhookResult: WebhookSyncResult | null = null;
  if (freshConfig.botToken && !skipWebhook) {
    try {
      const r = await applyWebhook();
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (err) {
      const e = err as { code?: string; params?: Record<string, unknown> } | null | undefined;
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        ...(e?.code
          ? { code: e.code, params: e.params }
          : { message: sanitizeTelegramError(e, freshConfig.botToken) }),
      };
    }
  }
  const webhook: WebhookStatus = webhookResult
    ? webhookResult.ok
      ? {
          ok: true,
          expectedUrl: webhookResult.webhookUrl,
          connected: true,
          info: webhookResult.webhook || undefined,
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
