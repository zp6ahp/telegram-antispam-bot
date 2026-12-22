import { getConfig } from '../runtime-config.js';
import { getApi } from '../telegram.js';
import { BOT_COMMANDS, ALLOWED_UPDATES } from './constants.js';

/**
 * Устанавливает вебхук Telegram на ${appUrl}/api/webhook и меню команд.
 * Требует токен бота и секрет вебхука (чтобы входящие запросы проверялись).
 */
export async function applyWebhook({ dropPendingUpdates = false } = {}) {
  const config = await getConfig();
  if (!config.botToken) {
    throw new Error('Токен бота не задан. Укажите его в админке: «Настройки бота» → «Токен бота».');
  }
  if (!config.appUrl) {
    throw new Error('Не задан публичный адрес приложения (APP_URL). Укажите его в настройках бота.');
  }
  if (!/^https:\/\//i.test(config.appUrl)) {
    throw new Error('APP_URL должен начинаться с https:// — Telegram принимает вебхуки только по HTTPS.');
  }
  if (!config.webhookSecret) {
    throw new Error('Секрет вебхука не задан. Сгенерируйте его и сохраните настройки бота.');
  }

  const api = await getApi();
  const webhookUrl = `${config.appUrl}/api/webhook`;
  await api.setWebhook(webhookUrl, {
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: Boolean(dropPendingUpdates),
    secret_token: config.webhookSecret,
  });
  await api.setMyCommands(BOT_COMMANDS);
  const info = await api.getWebhookInfo();
  return {
    webhookUrl,
    webhook: {
      url: info.url || '',
      pending_update_count: Number(info.pending_update_count) || 0,
      last_error_date: info.last_error_date || null,
      last_error_message: info.last_error_message || null,
      allowed_updates: info.allowed_updates || [],
    },
    commands: BOT_COMMANDS.length,
  };
}

export async function removeWebhook({ dropPendingUpdates = false } = {}) {
  const api = await getApi();
  await api.deleteWebhook({ drop_pending_updates: Boolean(dropPendingUpdates) });
  return { ok: true };
}
