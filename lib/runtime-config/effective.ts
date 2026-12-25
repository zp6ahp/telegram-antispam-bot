import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { getEnvFallback, getStorageConfig, decryptSecrets } from '../config.ts';
import { readConfigDoc, normalizeDoc } from './doc.ts';

/**
 * Эффективная конфигурация: значения из панели (Redis) имеют приоритет,
 * переменные окружения используются как fallback для первого запуска/совместимости.
 * Секреты расшифровываются только в памяти сервера и никогда не возвращаются наружу.
 */
export async function getConfig(): Promise<AsbRuntimeConfig> {
  const env = getEnvFallback();
  const raw = await readConfigDoc();
  const doc = raw ? normalizeDoc(raw) : null;

  let secrets: Record<string, unknown> = {};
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
