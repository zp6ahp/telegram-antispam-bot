import { parseAdminIdList } from './validation.js';

export function getStorageConfig() {
  const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const redisToken = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  return { redisUrl, redisToken, configured: Boolean(redisUrl && redisToken) };
}

export function storageConfigured() {
  return getStorageConfig().configured;
}

export function trimSlash(/** @type {any} */ url) {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '');
}

export function detectedAppUrl() {
  const explicit = trimSlash(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL);
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return '';
}

export const DEFAULT_TELEGRAM_API_ROOT = 'https://api.telegram.org';

/** Корень Telegram Bot API; переопределяется TELEGRAM_API_ROOT для E2E/локального прокси. */
export function telegramApiRoot() {
  return trimSlash(process.env.TELEGRAM_API_ROOT || DEFAULT_TELEGRAM_API_ROOT) || DEFAULT_TELEGRAM_API_ROOT;
}

export function getEnvSetupSecret() {
  return (process.env.SETUP_SECRET || process.env.CRON_SECRET || '').trim();
}

/**
 * Код первого входа в мастер настройки /admin (пока панель не настроена).
 * По умолчанию — 2468; переопределяется переменной FIRST_RUN_PASSWORD
 * (или FIRST_RUN_PIN), а для совместимости — SETUP_SECRET / CRON_SECRET.
 */
export const DEFAULT_FIRST_RUN_PASSWORD = '2468';

export function hasConfiguredFirstRunCode() {
  return Boolean(
    (
      process.env.FIRST_RUN_PASSWORD ||
      process.env.FIRST_RUN_PIN ||
      process.env.SETUP_SECRET ||
      process.env.CRON_SECRET ||
      ''
    ).trim()
  );
}

export function isDefaultFirstRunCodeAllowed() {
  return (
    process.env.NODE_ENV === 'development' ||
    process.env.NODE_ENV === 'test' ||
    process.env.ALLOW_DEFAULT_FIRST_RUN_CODE === '1'
  );
}

export function isFirstRunCodeAvailable() {
  return hasConfiguredFirstRunCode() || isDefaultFirstRunCodeAllowed();
}

/**
 * Возвращает действующий код первого входа или '' если код недоступен
 * (production без FIRST_RUN_PASSWORD/SETUP_SECRET).
 */
export function getFirstRunPassword() {
  const configured = (
    process.env.FIRST_RUN_PASSWORD ||
    process.env.FIRST_RUN_PIN ||
    process.env.SETUP_SECRET ||
    process.env.CRON_SECRET ||
    ''
  ).trim();
  if (configured) return configured;
  return isDefaultFirstRunCodeAllowed() ? DEFAULT_FIRST_RUN_PASSWORD : '';
}

export function getEnvFallback() {
  return {
    botToken: (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    webhookSecret: (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    setupSecret: getEnvSetupSecret(),
    adminIds: parseAdminIdList(process.env.ADMIN_IDS || process.env.ADMIN_ID || ''),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    casApiKey: (process.env.CAS_API_KEY || '').trim(),
    appUrl: detectedAppUrl(),
  };
}
