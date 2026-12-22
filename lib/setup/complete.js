import { getConfig, initFirstConfig } from '../runtime-config.js';
import { syncWebhookAfterSave } from '../system-service.js';

/**
 * Создаёт первичную конфигурацию и пытается применить вебхук.
 * @returns {Promise<{ok:true, freshConfig:object, webhookResult:object}|{ok:false, status:number, error:string, cause?:Error}>}
 */
export async function completeSetup({ password, adminIds, botToken, botUsername, botId }) {
  let created;
  try {
    created = await initFirstConfig({
      password,
      adminIds,
      botToken,
      botUsername,
      botId,
      updatedBy: 'Первичная настройка',
    });
  } catch (error) {
    return {
      ok: false,
      status: 500,
      error: 'Не удалось сохранить настройки. Проверьте подключение Redis.',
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
      error: 'Настройки сохранены, но не удалось перечитать конфигурацию.',
      cause: error,
    };
  }

  let webhookResult;
  if (freshConfig.botToken) {
    const synced = await syncWebhookAfterSave(freshConfig);
    webhookResult = synced.webhookResult || {
      ok: false,
      skipped: true,
      message: 'Токен бота не указан — добавьте его в разделе «Настройки бота».',
    };
  } else {
    webhookResult = {
      ok: false,
      skipped: true,
      message: 'Токен бота не указан — добавьте его в разделе «Настройки бота».',
    };
  }

  return { ok: true, freshConfig, webhookResult };
}
