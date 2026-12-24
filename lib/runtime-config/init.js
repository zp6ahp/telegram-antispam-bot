import crypto from 'node:crypto';
import { kvSetNX } from '../store.js';
import {
  getEnvFallback,
  encryptSecrets,
  parseAdminIdList,
  hashPassword,
} from '../config.js';
import { CONFIG_KEY, normalizeDoc } from './doc.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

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
  updatedBy = '',
  locale = DEFAULT_LOCALE,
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
    updatedBy: updatedBy || t(locale, 'api.roleSetup'),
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
    return { ok: false, error: t(locale, 'api.setup.alreadyDone') };
  }
  return { ok: true };
}
