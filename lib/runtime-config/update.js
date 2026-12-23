import { setJSON, withLock } from '../store.js';
import { encryptSecrets, decryptSecrets, parseAdminIdList, hashPassword } from '../config.js';
import { CONFIG_KEY, readConfigDoc, normalizeDoc } from './doc.js';

/**
 * Обновляет системные настройки (только переданные поля).
 * Секретные поля передаются как есть и сразу шифруются; пустые значения игнорируются.
 */
export async function updateSystemConfig(patch = {}, { updatedBy = '' } = {}) {
  return withLock('lock:config', async () => {
    const existingRaw = await readConfigDoc();
    const doc = normalizeDoc(existingRaw || {});

    const hasNewSecrets = Boolean(
      patch.botToken || patch.webhookSecret || patch.setupSecret || patch.casApiKey || patch.newPassword
    );
    let secrets = {};
    let secretsReset = false;
    if (doc.secrets) {
      const decrypted = decryptSecrets(doc.secrets);
      if (!decrypted) {
        // Не смогли расшифровать старые секреты. Не затираем их молча при сохранении
        // обычных настроек — сброс возможен только вместе с вводом новых секретов.
        if (!hasNewSecrets) {
          return {
            ok: false,
            error:
              'Сохранённые секреты не удалось расшифровать. Введите новые секреты (токен, секреты вебхука/настройки, пароль) и сохраните ещё раз.',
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
    return { ok: true, passwordChanged, secretsReset };
  });
}
