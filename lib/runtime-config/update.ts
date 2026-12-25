import { setJSON, withLock } from '../store.ts';
import { encryptSecrets, decryptSecrets, parseAdminIdList, hashPassword } from '../config.ts';
import { CONFIG_KEY, readConfigDoc, normalizeDoc } from './doc.ts';
import { invalidateConfigCache } from './effective.ts';

export interface SystemConfigPatch {
  adminIds?: unknown;
  appUrl?: unknown;
  botToken?: string;
  botUsername?: string;
  webhookSecret?: string;
  setupSecret?: string;
  casApiKey?: string;
  newPassword?: string;
  [key: string]: unknown;
}

export type UpdateSystemConfigResult =
  | { ok: true; passwordChanged: boolean; secretsReset: boolean }
  | { ok: false; code: string; params?: Record<string, unknown> };

/**
 * Обновляет системные настройки (только переданные поля).
 * Секретные поля передаются как есть и сразу шифруются; пустые значения игнорируются.
 */
export async function updateSystemConfig(
  patch: SystemConfigPatch = {},
  { updatedBy = '' }: { updatedBy?: string } = {}
): Promise<UpdateSystemConfigResult> {
  return withLock('lock:config', async (): Promise<UpdateSystemConfigResult> => {
    const existingRaw = await readConfigDoc();
    const doc = normalizeDoc(existingRaw || {});

    const hasNewSecrets = Boolean(
      patch.botToken || patch.webhookSecret || patch.setupSecret || patch.casApiKey || patch.newPassword
    );
    let secrets: Record<string, unknown> = {};
    let secretsReset = false;
    if (doc.secrets) {
      const decrypted = decryptSecrets(doc.secrets);
      if (!decrypted) {
        // Не смогли расшифровать старые секреты. Не затираем их молча при сохранении
        // обычных настроек — сброс возможен только вместе с вводом новых секретов.
        if (!hasNewSecrets) {
          return {
            ok: false,
            code: 'api.system.secretsUnreadable',
          };
        }
        secrets = {};
        secretsReset = true;
      } else {
        secrets = { ...decrypted };
      }
    }

    if (patch.adminIds !== undefined) {
      doc.adminIds = parseAdminIdList(patch.adminIds);
      doc.adminIdsConfigured = true;
    }
    if (patch.appUrl !== undefined) {
      doc.appUrl = String(patch.appUrl || '').trim();
    }
    if (patch.botToken) {
      secrets.botToken = patch.botToken;
      doc.botId = Number(String(patch.botToken).split(':')[0]) || doc.botId || 0;
      if (patch.botUsername !== undefined) doc.botUsername = patch.botUsername || '';
    }
    if (patch.webhookSecret) secrets.webhookSecret = patch.webhookSecret;
    if (patch.setupSecret) secrets.setupSecret = patch.setupSecret;
    if (patch.casApiKey) secrets.casApiKey = patch.casApiKey;

    let passwordChanged = false;
    if (patch.newPassword) {
      secrets.adminPasswordHash = hashPassword(patch.newPassword);
      passwordChanged = true;
    }

    if (passwordChanged) {
      doc.authVersion = Math.max(1, Number(doc.authVersion) || 1) + 1;
    }

    doc.updatedAt = Date.now();
    doc.updatedBy = String(updatedBy || '').slice(0, 120);
    doc.secrets = encryptSecrets(secrets);
    doc.version = 1;

    await setJSON(CONFIG_KEY, doc);
    invalidateConfigCache();
    return { ok: true, passwordChanged, secretsReset };
  });
}
