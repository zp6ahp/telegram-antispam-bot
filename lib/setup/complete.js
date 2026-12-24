import { getConfig, initFirstConfig } from '../runtime-config.js';
import { syncWebhookAfterSave } from '../system-service.js';

/**
 * Создаёт первичную конфигурацию и пытается применить вебхук.
 * Ошибки возвращает кодами (code/params); локализация — на границе API.
 * @returns {Promise<{ok:true, freshConfig:object, webhookResult:object}|{ok:false, status:number, code:string, params?:object, cause?:Error}>}
 */
export async function completeSetup({ password, adminIds, botToken, botUsername, botId, updatedBy = '' }) {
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
      cause: error,
    };
  }
  if (!created.ok) {
    return { ok: false, status: 409, code: created.code, params: created.params };
  }

  let freshConfig;
  try {
    freshConfig = await getConfig();
  } catch (error) {
    return {
      ok: false,
      status: 500,
      code: 'api.setup.savedRereadFailed',
      cause: error,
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
