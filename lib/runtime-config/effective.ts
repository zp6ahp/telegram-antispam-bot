import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { getEnvFallback, getStorageConfig, decryptSecrets } from '../config.ts';
import { readConfigDoc, normalizeDoc } from './doc.ts';

/**
 * Эффективная конфигурация: значения из панели (Redis) имеют приоритет,
 * переменные окружения используются как fallback для первого запуска/совместимости.
 * Секреты расшифровываются только в памяти сервера и никогда не возвращаются наружу.
 */
const DEFAULT_CONFIG_CACHE_MS = 3000;

interface ConfigCacheEntry {
  value: AsbRuntimeConfig;
  expiresAt: number;
}

let configCache: ConfigCacheEntry | null = null;
let configEpoch = 0;

function configCacheTtlMs(): number {
  const raw = process.env.ASB_CONFIG_CACHE_MS;
  if (raw !== undefined && raw !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return process.env.NODE_ENV === 'production' ? DEFAULT_CONFIG_CACHE_MS : 0;
}

/** Сбрасывает кэш эффективной конфигурации (вызывается после любой записи app:config). */
export function invalidateConfigCache(): void {
  configCache = null;
  configEpoch++;
}

/**
 * Эффективная конфигурация с коротким per-instance кэшем (по умолчанию 3 c в production).
 * Изменения в панели инвалидируют кэш локально; другие инстансы подхватят их по TTL.
 */
export async function getConfig({ fresh = false }: { fresh?: boolean } = {}): Promise<AsbRuntimeConfig> {
  const ttlMs = configCacheTtlMs();
  if (!fresh && ttlMs > 0 && configCache && configCache.expiresAt > Date.now()) {
    return configCache.value;
  }
  const epoch = configEpoch;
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

  const config: AsbRuntimeConfig = {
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
  if (ttlMs > 0 && epoch === configEpoch) {
    configCache = { value: config, expiresAt: Date.now() + ttlMs };
  }
  return config;
}
