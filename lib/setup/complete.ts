import type { AsbRuntimeConfig } from '@/types/domain.ts';
import type { WebhookSyncResult } from '../system-service/webhook.ts';
import { getConfig, initFirstConfig } from '../runtime-config.ts';
import { syncWebhookAfterSave } from '../system-service.ts';

/**
 * Создаёт первичную конфигурацию и пытается применить вебхук.
 * Ошибки возвращает кодами (code/params); локализация — на границе API.
 */
export interface CompleteSetupInput {
  password: string;
  adminIds: number[] | string;
  botToken?: string;
  botUsername?: string;
  botId?: number;
  updatedBy?: string;
}

export type CompleteSetupResult =
  | { ok: true; freshConfig: AsbRuntimeConfig; webhookResult: WebhookSyncResult | { ok: false; skipped: true; code: string } }
  | { ok: false; status: number; code: string; params?: Record<string, unknown>; cause?: Error };

export async function completeSetup({
  password,
  adminIds,
  botToken = '',
  botUsername = '',
  botId = 0,
  updatedBy = '',
}: CompleteSetupInput): Promise<CompleteSetupResult> {
  let created: Awaited<ReturnType<typeof initFirstConfig>>;
  try {
    created = await initFirstConfig({
      password,
      adminIds,
      botToken,
      botUsername,
      botId,
      updatedBy,
    });
  } catch (error) {
    return {
      ok: false,
      status: 500,
      code: 'api.setup.saveFailed',
      cause: error as Error,
    };
  }
  if (!created.ok) {
    const failed = created as { code: string; params?: Record<string, unknown> };
    return { ok: false, status: 409, code: failed.code, params: failed.params };
  }

  let freshConfig: AsbRuntimeConfig;
  try {
    freshConfig = await getConfig();
  } catch (error) {
    return {
      ok: false,
      status: 500,
      code: 'api.setup.savedRereadFailed',
      cause: error as Error,
    };
  }

  let webhookResult: WebhookSyncResult | { ok: false; skipped: true; code: string };
  if (freshConfig.botToken) {
    const synced = await syncWebhookAfterSave(freshConfig);
    webhookResult = synced.webhookResult || {
      ok: false,
      skipped: true,
      code: 'api.setup.tokenMissing',
    };
  } else {
    webhookResult = {
      ok: false,
      skipped: true,
      code: 'api.setup.tokenMissing',
    };
  }

  return { ok: true, freshConfig, webhookResult };
}
