function parseIds(value) {
  return String(value || '')
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n !== 0);
}

function trimSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Конфигурация читается из переменных окружения при каждом вызове,
 * чтобы не кэшировать значения между запросами.
 */
export function getConfig() {
  const appUrl =
    trimSlash(process.env.APP_URL) ||
    trimSlash(process.env.NEXT_PUBLIC_APP_URL) ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '');

  return {
    botToken: process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '',
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
    appUrl,
    adminIds: parseIds(process.env.ADMIN_IDS || process.env.ADMIN_ID || ''),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    sessionSecret: process.env.SESSION_SECRET || '',
    setupSecret:
      process.env.SETUP_SECRET || process.env.CRON_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET || '',
    redisUrl: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '',
    redisToken: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '',
  };
}

export function storageConfigured() {
  const c = getConfig();
  return Boolean(c.redisUrl && c.redisToken);
}
