import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from '../config.ts';
import { verifyBotToken } from '../webhook-setup.ts';
import type { SystemConfigPatch } from '../runtime-config/update.ts';

/**
 * Валидирует тело PUT /api/admin/system и собирает patch для updateSystemConfig.
 * Секретные поля только принимаются; пустые значения = «не менять».
 */
export type SystemPatchResult =
  | { ok: true; patch: SystemConfigPatch }
  | { ok: false; code: string; params?: Record<string, unknown> };

export async function buildSystemPatch(body: unknown): Promise<SystemPatchResult> {
  if (!body || typeof body !== 'object') return { ok: false, code: 'api.expectedJson' };
  const src = body as Record<string, unknown>;
  const patch: SystemConfigPatch = {};

  if (src.adminIds !== undefined) {
    const check = parseAdminIdsInput(src.adminIds);
    if (!check.ok) return { ok: false, code: check.code, params: check.params };
    patch.adminIds = check.ids;
  }

  if (src.appUrl !== undefined) {
    const url = normalizeAppUrl(src.appUrl);
    if (url === null) {
      return { ok: false, code: 'api.system.invalidAppUrl' };
    }
    patch.appUrl = url;
  }

  if (src.newPassword !== undefined && String(src.newPassword) !== '') {
    if (!isValidPassword(String(src.newPassword))) {
      return { ok: false, code: 'api.system.passwordShort' };
    }
    patch.newPassword = String(src.newPassword);
  }

  if (src.webhookSecret !== undefined && String(src.webhookSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(src.webhookSecret);
    if (!secret) {
      return { ok: false, code: 'api.system.webhookSecretInvalid' };
    }
    patch.webhookSecret = secret;
  }

  if (src.setupSecret !== undefined && String(src.setupSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(src.setupSecret);
    if (!secret) {
      return { ok: false, code: 'api.system.setupSecretInvalid' };
    }
    patch.setupSecret = secret;
  }

  if (src.casApiKey !== undefined && String(src.casApiKey).trim() !== '') {
    const key = String(src.casApiKey).trim();
    if (!/^\S{8,200}$/.test(key)) {
      return { ok: false, code: 'api.system.casKeyInvalid' };
    }
    patch.casApiKey = key;
  }

  if (src.botToken !== undefined && String(src.botToken).trim() !== '') {
    const token = String(src.botToken).trim();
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
