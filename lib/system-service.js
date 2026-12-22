import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from './config.js';
import { verifyBotToken, applyWebhook, getWebhookStatus } from './webhook-setup.js';

/**
 * Валидирует тело PUT /api/admin/system и собирает patch для updateSystemConfig.
 * Секретные поля только принимаются; пустые значения = «не менять».
 * @returns {Promise<{ok:true, patch:object}|{ok:false, error:string}>}
 */
export async function buildSystemPatch(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Ожидается JSON.' };
  const patch = {};

  if (body.adminIds !== undefined) {
    const check = parseAdminIdsInput(body.adminIds);
    if (!check.ok) return { ok: false, error: check.error };
    patch.adminIds = check.ids;
  }

  if (body.appUrl !== undefined) {
    const url = normalizeAppUrl(body.appUrl);
    if (url === null) {
      return { ok: false, error: 'Некорректный адрес приложения. Пример: https://my-bot.vercel.app' };
    }
    patch.appUrl = url;
  }

  if (body.newPassword !== undefined && String(body.newPassword) !== '') {
    if (!isValidPassword(String(body.newPassword))) {
      return { ok: false, error: 'Пароль должен быть не короче 8 символов.' };
    }
    patch.newPassword = String(body.newPassword);
  }

  if (body.webhookSecret !== undefined && String(body.webhookSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.webhookSecret);
    if (!secret) {
      return { ok: false, error: 'Секрет вебхука: от 8 до 256 символов, только латиница, цифры, «_» и «-».' };
    }
    patch.webhookSecret = secret;
  }

  if (body.setupSecret !== undefined && String(body.setupSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.setupSecret);
    if (!secret) {
      return { ok: false, error: 'Секрет настройки: от 8 до 256 символов, только латиница, цифры, «_» и «-».' };
    }
    patch.setupSecret = secret;
  }

  if (body.casApiKey !== undefined && String(body.casApiKey).trim() !== '') {
    const key = String(body.casApiKey).trim();
    if (!/^\S{8,200}$/.test(key)) {
      return { ok: false, error: 'CAS API key: от 8 до 200 символов без пробелов.' };
    }
    patch.casApiKey = key;
  }

  if (body.botToken !== undefined && String(body.botToken).trim() !== '') {
    const token = String(body.botToken).trim();
    if (!isTelegramTokenFormat(token)) {
      return { ok: false, error: 'Неверный формат токена бота. Пример: 123456789:AA…' };
    }
    const check = await verifyBotToken(token);
    if (!check.ok) return { ok: false, error: check.error };
    patch.botToken = token;
    patch.botUsername = check.username;
  }

  return { ok: true, patch };
}

/**
 * Пытается применить вебхук после сохранения настроек (если есть токен) и возвращает
 * результат применения + актуальный статус вебхука. Ошибки не бросает.
 */
export async function syncWebhookAfterSave(freshConfig, { skipWebhook = false } = {}) {
  let webhookResult = null;
  if (freshConfig.botToken && !skipWebhook) {
    try {
      const r = await applyWebhook();
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (err) {
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        message: String(err?.description || err?.message || err),
      };
    }
  }
  const webhook = webhookResult
    ? webhookResult.ok
      ? {
          ok: true,
          expectedUrl: webhookResult.webhookUrl,
          connected: true,
          info: webhookResult.webhook,
          hasSecret: Boolean(freshConfig.webhookSecret),
        }
      : { ok: false, message: webhookResult.message, skipped: webhookResult.skipped }
    : await getWebhookStatus();
  return { webhookResult, webhook };
}
