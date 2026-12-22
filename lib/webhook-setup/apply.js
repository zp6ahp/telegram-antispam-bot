import { getConfig } from '../runtime-config.js';
import { getApi } from '../telegram.js';
import { BOT_COMMANDS, ALLOWED_UPDATES } from './constants.js';
import { sanitizeTelegramError } from './api.js';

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
  try {
    await api.setWebhook(webhookUrl, {
      allowed_updates: ALLOWED_UPDATES,
      drop_pending_updates: Boolean(dropPendingUpdates),
      secret_token: config.webhookSecret,
    });
  } catch (error) {
    throw new Error(sanitizeTelegramError(error, config.botToken));
  }
  let commandsOk = true;
  let commandsError = '';
  try {
    await api.setMyCommands(BOT_COMMANDS);
  } catch (error) {
    commandsOk = false;
    commandsError = sanitizeTelegramError(error, config.botToken);
    console.warn('[webhook] setMyCommands failed:', commandsError);
  }
  let info = null;
  let webhookInfoError = '';
  try {
    info = await api.getWebhookInfo();
  } catch (error) {
    webhookInfoError = sanitizeTelegramError(error, config.botToken);
    console.warn('[webhook] getWebhookInfo failed:', webhookInfoError);
  }
  return {
    webhookUrl,
    webhook: info
      ? {
          url: info.url || '',
          pending_update_count: Number(info.pending_update_count) || 0,
          last_error_date: info.last_error_date || null,
          last_error_message: info.last_error_message || null,
          allowed_updates: info.allowed_updates || [],
        }
      : null,
    commands: BOT_COMMANDS.length,
    commandsOk,
    ...(commandsError ? { commandsError } : {}),
    ...(webhookInfoError ? { webhookInfoError } : {}),
  };
}

export async function removeWebhook({ dropPendingUpdates = false } = {}) {
  const api = await getApi();
  await api.deleteWebhook({ drop_pending_updates: Boolean(dropPendingUpdates) });
  return { ok: true };
}
