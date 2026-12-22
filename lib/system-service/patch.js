import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from '../config.js';
import { verifyBotToken } from '../webhook-setup.js';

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
