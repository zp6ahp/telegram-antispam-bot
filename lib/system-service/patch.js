import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from '../config.js';
import { verifyBotToken } from '../webhook-setup.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Валидирует тело PUT /api/admin/system и собирает patch для updateSystemConfig.
 * Секретные поля только принимаются; пустые значения = «не менять».
 * @returns {Promise<{ok:true, patch:object}|{ok:false, error:string}>}
 */
export async function buildSystemPatch(body, locale = DEFAULT_LOCALE) {
  if (!body || typeof body !== 'object') return { ok: false, error: t(locale, 'api.expectedJson') };
  const patch = {};

  if (body.adminIds !== undefined) {
    const check = parseAdminIdsInput(body.adminIds, locale);
    if (!check.ok) return { ok: false, error: check.error };
    patch.adminIds = check.ids;
  }

  if (body.appUrl !== undefined) {
    const url = normalizeAppUrl(body.appUrl);
    if (url === null) {
      return { ok: false, error: t(locale, 'api.system.invalidAppUrl') };
    }
    patch.appUrl = url;
  }

  if (body.newPassword !== undefined && String(body.newPassword) !== '') {
    if (!isValidPassword(String(body.newPassword))) {
      return { ok: false, error: t(locale, 'api.system.passwordShort') };
    }
    patch.newPassword = String(body.newPassword);
  }

  if (body.webhookSecret !== undefined && String(body.webhookSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.webhookSecret);
    if (!secret) {
      return { ok: false, error: t(locale, 'api.system.webhookSecretInvalid') };
    }
    patch.webhookSecret = secret;
  }

  if (body.setupSecret !== undefined && String(body.setupSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.setupSecret);
    if (!secret) {
      return { ok: false, error: t(locale, 'api.system.setupSecretInvalid') };
    }
    patch.setupSecret = secret;
  }

  if (body.casApiKey !== undefined && String(body.casApiKey).trim() !== '') {
    const key = String(body.casApiKey).trim();
    if (!/^\S{8,200}$/.test(key)) {
      return { ok: false, error: t(locale, 'api.system.casKeyInvalid') };
    }
    patch.casApiKey = key;
  }

  if (body.botToken !== undefined && String(body.botToken).trim() !== '') {
    const token = String(body.botToken).trim();
    if (!isTelegramTokenFormat(token)) {
      return { ok: false, error: t(locale, 'api.system.tokenFormatInvalid') };
    }
    const check = await verifyBotToken(token, locale);
    if (!check.ok) return { ok: false, error: check.error };
    patch.botToken = token;
    patch.botUsername = check.username;
  }

  return { ok: true, patch };
}
