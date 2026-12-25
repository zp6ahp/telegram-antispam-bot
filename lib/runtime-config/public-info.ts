import type { AsbPublicSystemInfo, AsbRuntimeConfig } from '@/types/domain.ts';
/**
 * Первичная настройка нужна, когда нет ни одного способа войти:
 * нет пароля в панели, нет ADMIN_PASSWORD в окружении и нет пары BOT_TOKEN + ADMIN_IDS
 * (которая позволила бы войти через Telegram Mini App).
 */
export function isSetupRequired(config: AsbRuntimeConfig | null | undefined): boolean {
  if (!config) return false;
  if (config.adminPasswordSet) return false;
  if (config.envAdminPasswordSet) return false;
  if (config.botToken && config.adminIds.length > 0) return false;
  return true;
}

/** Безопасная (без секретов) информация о системе для админки. */
export function publicSystemInfo(config: AsbRuntimeConfig): AsbPublicSystemInfo {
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
