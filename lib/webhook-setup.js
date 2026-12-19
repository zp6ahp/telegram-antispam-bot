import { getConfig } from './config.js';
import { getApi } from './telegram.js';

export const BOT_COMMANDS = [
  { command: 'help', description: 'Справка по командам' },
  { command: 'rules', description: 'Правила чата' },
  { command: 'report', description: 'Пожаловаться на сообщение' },
  { command: 'warns', description: 'Предупреждения пользователя' },
  { command: 'id', description: 'ID чата и пользователя' },
  { command: 'settings', description: 'Настройки чата (для админов)' },
  { command: 'admin', description: 'Веб-панель управления' },
];

export const ALLOWED_UPDATES = [
  'message',
  'callback_query',
  'my_chat_member',
  'chat_member',
  'chat_join_request',
];

/**
 * Устанавливает вебхук Telegram на ${APP_URL}/api/webhook и меню команд.
 */
export async function applyWebhook({ dropPendingUpdates = false } = {}) {
  const config = getConfig();
  if (!config.botToken) throw new Error('BOT_TOKEN не задан в переменных окружения');
  if (!config.appUrl) throw new Error('APP_URL не задан в переменных окружения');
  if (!/^https:\/\//i.test(config.appUrl)) {
    throw new Error('APP_URL должен начинаться с https:// (Telegram принимает вебхуки только по HTTPS)');
  }

  const api = getApi();
  const webhookUrl = `${config.appUrl}/api/webhook`;
  const options = {
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: Boolean(dropPendingUpdates),
  };
  if (config.webhookSecret) options.secret_token = config.webhookSecret;

  await api.setWebhook(webhookUrl, options);
  await api.setMyCommands(BOT_COMMANDS);
  const info = await api.getWebhookInfo();
  return {
    webhookUrl,
    webhook: {
      url: info.url,
      pending_update_count: info.pending_update_count,
      last_error_date: info.last_error_date || null,
      last_error_message: info.last_error_message || null,
      allowed_updates: info.allowed_updates || [],
    },
    commands: BOT_COMMANDS.length,
  };
}

export async function removeWebhook() {
  const api = getApi();
  await api.deleteWebhook({ drop_pending_updates: false });
  return { ok: true };
}
