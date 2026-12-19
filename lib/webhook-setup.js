import crypto from 'node:crypto';
import { getConfig } from './runtime-config.js';
import { isTelegramTokenFormat } from './config.js';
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

export function generateWebhookSecret() {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Проверяет токен бота через getMe. Сообщения об ошибках не содержат токен
 * и URL запроса; сетевые ошибки возвращаются обезличенно.
 * @returns {Promise<{ok:true, botId:number, username:string, firstName:string}|{ok:false, error:string}>}
 */
export async function verifyBotToken(token) {
  const clean = String(token || '').trim();
  if (!isTelegramTokenFormat(clean)) {
    return {
      ok: false,
      error: 'Неверный формат токена. Ожидается строка вида 123456789:AA…, полученная у @BotFather.',
    };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${clean}/getMe`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !data.result) {
      const desc = data && data.description ? String(data.description).slice(0, 140) : `HTTP ${res.status}`;
      return { ok: false, error: `Telegram отклонил токен: ${desc}` };
    }
    return {
      ok: true,
      botId: Number(data.result.id) || 0,
      username: String(data.result.username || ''),
      firstName: String(data.result.first_name || ''),
    };
  } catch {
    return {
      ok: false,
      error: 'Не удалось связаться с Telegram API для проверки токена. Попробуйте ещё раз.',
    };
  }
}

/**
 * Статус вебхука (без секретов). Никогда не возвращает токен и не пробрасывает
 * текст сетевой ошибки, который может содержать URL с токеном.
 */
export async function getWebhookStatus() {
  let config;
  try {
    config = await getConfig();
  } catch {
    return { ok: false, reason: 'storage', message: 'Не удалось прочитать настройки.' };
  }
  if (!config.botToken) {
    return { ok: false, reason: 'no_token', message: 'Токен бота не задан.' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${config.botToken}/getWebhookInfo`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !data.result) {
      const desc = data && data.description ? String(data.description).slice(0, 160) : `HTTP ${res.status}`;
      return { ok: false, reason: 'api_error', message: `Telegram API: ${desc}` };
    }
    const info = data.result;
    const expectedUrl = config.appUrl ? `${config.appUrl}/api/webhook` : '';
    return {
      ok: true,
      expectedUrl,
      connected: Boolean(info.url && expectedUrl && info.url === expectedUrl),
      url: String(info.url || ''),
      info: {
        url: String(info.url || ''),
        pending_update_count: Number(info.pending_update_count) || 0,
        last_error_date: info.last_error_date || null,
        last_error_message: info.last_error_message ? String(info.last_error_message).slice(0, 300) : null,
        allowed_updates: Array.isArray(info.allowed_updates) ? info.allowed_updates : [],
      },
      hasSecret: Boolean(config.webhookSecret),
    };
  } catch {
    return {
      ok: false,
      reason: 'network',
      message: 'Не удалось получить статус вебхука из Telegram API. Проверьте токен и подключение.',
    };
  }
}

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

export async function removeWebhook() {
  const api = await getApi();
  await api.deleteWebhook({ drop_pending_updates: false });
  return { ok: true };
}
