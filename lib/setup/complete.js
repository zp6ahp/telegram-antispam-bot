import { getConfig, initFirstConfig } from '../runtime-config.js';
import { syncWebhookAfterSave } from '../system-service.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Создаёт первичную конфигурацию и пытается применить вебхук.
 * @returns {Promise<{ok:true, freshConfig:object, webhookResult:object}|{ok:false, status:number, error:string, cause?:Error}>}
 */
export async function completeSetup({ password, adminIds, botToken, botUsername, botId }, locale = DEFAULT_LOCALE) {
  let created;
  try {
    created = await initFirstConfig({
      password,
      adminIds,
      botToken,
      botUsername,
      botId,
      updatedBy: t(locale, 'api.roleSetup'),
      locale,
    });
  } catch (error) {
    return {
      ok: false,
      status: 500,
      error: t(locale, 'api.setup.saveFailed'),
      cause: error,
    };
  }
  if (!created.ok) {
    return { ok: false, status: 409, error: created.error };
  }

  let freshConfig;
  try {
    freshConfig = await getConfig();
  } catch (error) {
    return {
      ok: false,
      status: 500,
      error: t(locale, 'api.setup.savedRereadFailed'),
      cause: error,
    };
  }

  let webhookResult;
  if (freshConfig.botToken) {
    const synced = await syncWebhookAfterSave(freshConfig, { locale });
    webhookResult = synced.webhookResult || {
      ok: false,
      skipped: true,
      message: t(locale, 'api.setup.tokenMissing'),
    };
  } else {
    webhookResult = {
      ok: false,
      skipped: true,
      message: t(locale, 'api.setup.tokenMissing'),
    };
  }

  return { ok: true, freshConfig, webhookResult };
}
