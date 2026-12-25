import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from '../config.ts';
import { verifyBotToken } from '../webhook-setup.ts';

/**
 * Валидирует тело PUT /api/admin/system и собирает patch для updateSystemConfig.
 * Секретные поля только принимаются; пустые значения = «не менять».
 * @param {any} body
 * @returns {Promise<{ok:true, patch:Record<string, any>}|{ok:false, code:string, params?:Record<string, unknown>}>}
 */
export type SystemPatchResult =
  | { ok: true; patch: Record<string, any> }
  | { ok: false; code: string; params?: Record<string, unknown> };

export async function buildSystemPatch(body: any): Promise<SystemPatchResult> {
  if (!body || typeof body !== 'object') return { ok: false, code: 'api.expectedJson' };
  const patch: Record<string, any> = {};

  if (body.adminIds !== undefined) {
    const check = parseAdminIdsInput(body.adminIds);
    if (!check.ok) return { ok: false, code: check.code, params: check.params };
    patch.adminIds = check.ids;
  }

  if (body.appUrl !== undefined) {
    const url = normalizeAppUrl(body.appUrl);
    if (url === null) {
      return { ok: false, code: 'api.system.invalidAppUrl' };
    }
    patch.appUrl = url;
  }

  if (body.newPassword !== undefined && String(body.newPassword) !== '') {
    if (!isValidPassword(String(body.newPassword))) {
      return { ok: false, code: 'api.system.passwordShort' };
    }
    patch.newPassword = String(body.newPassword);
  }

  if (body.webhookSecret !== undefined && String(body.webhookSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.webhookSecret);
    if (!secret) {
      return { ok: false, code: 'api.system.webhookSecretInvalid' };
    }
    patch.webhookSecret = secret;
  }

  if (body.setupSecret !== undefined && String(body.setupSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.setupSecret);
    if (!secret) {
      return { ok: false, code: 'api.system.setupSecretInvalid' };
    }
    patch.setupSecret = secret;
  }

  if (body.casApiKey !== undefined && String(body.casApiKey).trim() !== '') {
    const key = String(body.casApiKey).trim();
    if (!/^\S{8,200}$/.test(key)) {
      return { ok: false, code: 'api.system.casKeyInvalid' };
    }
    patch.casApiKey = key;
  }

  if (body.botToken !== undefined && String(body.botToken).trim() !== '') {
    const token = String(body.botToken).trim();
    if (!isTelegramTokenFormat(token)) {
      return { ok: false, code: 'api.system.tokenFormatInvalid' };
    }
    const check = await verifyBotToken(token);
    if (!check.ok) return { ok: false, code: check.code, params: check.params };
    patch.botToken = token;
    patch.botUsername = check.username;
  }

  return { ok: true, patch };
}
