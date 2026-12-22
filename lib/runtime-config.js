import crypto from 'node:crypto';
import { getJSON, setJSON, kvSetNX, withLock } from './store.js';
import {
  getEnvFallback,
  getStorageConfig,
  encryptSecrets,
  decryptSecrets,
  parseAdminIdList,
  hashPassword,
  isAdminId,
} from './config.js';

export const CONFIG_KEY = 'app:config';

export function isGlobalAdminInConfig(config, userId) {
  return isAdminId(config?.adminIds, userId);
}

export async function readConfigDoc() {
  const raw = await getJSON(CONFIG_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw;
}

function normalizeDoc(raw) {
  const doc = raw && typeof raw === 'object' ? raw : {};
  return {
    version: 1,
    updatedAt: Number(doc.updatedAt) || 0,
    updatedBy: typeof doc.updatedBy === 'string' ? doc.updatedBy : '',
    adminIds: parseAdminIdList(Array.isArray(doc.adminIds) ? doc.adminIds : []),
    adminIdsConfigured: Boolean(doc.adminIdsConfigured),
    appUrl: typeof doc.appUrl === 'string' ? doc.appUrl : '',
    botUsername: typeof doc.botUsername === 'string' ? doc.botUsername : '',
    botId: Number(doc.botId) || 0,
    authVersion: Number(doc.authVersion) || 1,
    secrets: doc.secrets && typeof doc.secrets === 'object' ? doc.secrets : null,
  };
}

/**
 * Эффективная конфигурация: значения из панели (Redis) имеют приоритет,
 * переменные окружения используются как fallback для первого запуска/совместимости.
 * Секреты расшифровываются только в памяти сервера и никогда не возвращаются наружу.
 */
export async function getConfig() {
  const env = getEnvFallback();
  const raw = await readConfigDoc();
  const doc = raw ? normalizeDoc(raw) : null;

  let secrets = {};
  let secretsUnreadable = false;
  if (doc?.secrets) {
    const decrypted = decryptSecrets(doc.secrets);
    if (decrypted) secrets = decrypted;
    else secretsUnreadable = true;
  }

  const panel = {
    botToken: typeof secrets.botToken === 'string' ? secrets.botToken : '',
    webhookSecret: typeof secrets.webhookSecret === 'string' ? secrets.webhookSecret : '',
    setupSecret: typeof secrets.setupSecret === 'string' ? secrets.setupSecret : '',
    adminPasswordHash: typeof secrets.adminPasswordHash === 'string' ? secrets.adminPasswordHash : '',
    casApiKey: typeof secrets.casApiKey === 'string' ? secrets.casApiKey : '',
  };

  const adminIds = doc?.adminIdsConfigured ? doc.adminIds : env.adminIds;
  const botToken = panel.botToken || env.botToken;
  const webhookSecret = panel.webhookSecret || env.webhookSecret;
  const setupSecret = panel.setupSecret || env.setupSecret || webhookSecret;
  const appUrl = (doc?.appUrl || env.appUrl || '').replace(/\/+$/, '');
  const botId = doc?.botId || (botToken.includes(':') ? Number(botToken.split(':')[0]) || 0 : 0);
  const casApiKey = panel.casApiKey || env.casApiKey || '';

  return {
    botToken,
    webhookSecret,
    setupSecret,
    appUrl,
    adminIds,
    botId,
    botUsername: doc?.botUsername || '',
    casApiKey,
    adminPasswordHash: panel.adminPasswordHash,
    adminPasswordSet: Boolean(panel.adminPasswordHash),
    envAdminPassword: env.adminPassword,
    envAdminPasswordSet: Boolean(env.adminPassword),
    authVersion: doc?.authVersion || 1,
    sources: {
      botToken: panel.botToken ? 'panel' : env.botToken ? 'env' : 'none',
      webhookSecret: panel.webhookSecret ? 'panel' : env.webhookSecret ? 'env' : 'none',
      setupSecret: panel.setupSecret
        ? 'panel'
        : env.setupSecret
          ? 'env'
          : webhookSecret
            ? 'webhook'
            : 'none',
      adminIds: doc?.adminIdsConfigured ? 'panel' : env.adminIds.length ? 'env' : 'none',
      appUrl: doc?.appUrl ? 'panel' : env.appUrl ? 'env' : 'none',
      adminPassword: panel.adminPasswordHash ? 'panel' : env.adminPassword ? 'env' : 'none',
      casApiKey: panel.casApiKey ? 'panel' : env.casApiKey ? 'env' : 'none',
    },
    panel: {
      botTokenSet: Boolean(panel.botToken),
      webhookSecretSet: Boolean(panel.webhookSecret),
      setupSecretSet: Boolean(panel.setupSecret),
      adminIdsConfigured: Boolean(doc?.adminIdsConfigured),
      appUrl: doc?.appUrl || '',
      casApiKeySet: Boolean(panel.casApiKey),
    },
    secretsUnreadable,
    hasConfigDoc: Boolean(doc),
    updatedAt: doc?.updatedAt || 0,
    updatedBy: doc?.updatedBy || '',
    detectedAppUrl: env.appUrl,
    storageConfigured: getStorageConfig().configured,
  };
}

/**
 * Первичная настройка нужна, когда нет ни одного способа войти:
 * нет пароля в панели, нет ADMIN_PASSWORD в окружении и нет пары BOT_TOKEN + ADMIN_IDS
 * (которая позволила бы войти через Telegram Mini App).
 */
export function isSetupRequired(config) {
  if (!config) return false;
  if (config.adminPasswordSet) return false;
  if (config.envAdminPasswordSet) return false;
  if (config.botToken && config.adminIds.length > 0) return false;
  return true;
}

/** Безопасная (без секретов) информация о системе для админки. */
export function publicSystemInfo(config) {
  return {
    bot: {
      botTokenSet: Boolean(config.botToken),
      source: config.sources.botToken,
      panelSet: config.panel.botTokenSet,
      botUsername: config.botUsername || '',
      botId: config.botId || 0,
    },
    webhookSecret: {
      set: Boolean(config.webhookSecret),
      source: config.sources.webhookSecret,
      panelSet: config.panel.webhookSecretSet,
    },
    setupSecret: {
      set: Boolean(config.setupSecret),
      source: config.sources.setupSecret,
      panelSet: config.panel.setupSecretSet,
    },
    cas: {
      keySet: Boolean(config.casApiKey),
      source: config.sources.casApiKey || 'none',
      panelSet: Boolean(config.panel.casApiKeySet),
    },
    adminIds: [...config.adminIds],
    adminIdsSource: config.sources.adminIds,
    appUrl: config.appUrl,
    appUrlSource: config.sources.appUrl,
    appUrlPanel: config.panel.appUrl,
    detectedAppUrl: config.detectedAppUrl,
    password: {
      panelSet: config.adminPasswordSet,
      envSet: config.envAdminPasswordSet,
      source: config.sources.adminPassword,
    },
    authVersion: config.authVersion,
    storage: {
      configured: config.storageConfigured,
      type: config.storageConfigured ? 'redis' : 'memory',
    },
    secretsUnreadable: Boolean(config.secretsUnreadable),
    updatedAt: config.updatedAt || 0,
    updatedBy: config.updatedBy || '',
    configDoc: Boolean(config.hasConfigDoc),
  };
}

/**
 * Первичная настройка панели. Атомарно занимает ключ app:config через SET NX,
 * поэтому одновременно выиграть гонку может только один запрос.
 */
export async function initFirstConfig({
  password,
  adminIds,
  botToken = '',
  botUsername = '',
  botId = 0,
  updatedBy = 'Первичная настройка',
}) {
  const env = getEnvFallback();
  const webhookSecret = env.webhookSecret || crypto.randomBytes(24).toString('hex');
  const secrets = {
    webhookSecret,
    adminPasswordHash: hashPassword(password),
  };
  if (botToken) secrets.botToken = botToken;

  const doc = normalizeDoc({
    version: 1,
    updatedAt: Date.now(),
    updatedBy,
    adminIds: parseAdminIdList(adminIds || []),
    adminIdsConfigured: true,
    appUrl: '',
    botUsername: botToken ? botUsername : '',
    botId: botToken ? botId : 0,
    authVersion: 1,
    secrets: encryptSecrets(secrets),
  });

  const claimed = await kvSetNX(CONFIG_KEY, JSON.stringify(doc), 0);
  if (!claimed) {
    return { ok: false, error: 'Панель уже настроена. Войдите с паролем.' };
  }
  return { ok: true };
}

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
