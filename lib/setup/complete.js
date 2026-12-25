// @ts-check
import { getConfig, initFirstConfig } from '../runtime-config.ts';
import { syncWebhookAfterSave } from '../system-service.js';

/**
 * Создаёт первичную конфигурацию и пытается применить вебхук.
 * Ошибки возвращает кодами (code/params); локализация — на границе API.
 * @param {{ password: string, adminIds: number[] | string, botToken?: string, botUsername?: string, botId?: number, updatedBy?: string }} input
 * @returns {Promise<{ok:true, freshConfig:any, webhookResult:any}|{ok:false, status:number, code:string, params?:Record<string, unknown>, cause?:Error}>}
 */
export async function completeSetup({ password, adminIds, botToken = '', botUsername = '', botId = 0, updatedBy = '' }) {
  let created;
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
      cause: /** @type {Error} */ (error),
    };
  }
  if (!created.ok) {
    const failed = /** @type {{ code: string, params?: Record<string, unknown> }} */ (created);
    return { ok: false, status: 409, code: failed.code, params: failed.params };
  }

  let freshConfig;
  try {
    freshConfig = await getConfig();
  } catch (error) {
    return {
      ok: false,
      status: 500,
      code: 'api.setup.savedRereadFailed',
      cause: /** @type {Error} */ (error),
    };
  }

  let webhookResult;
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
