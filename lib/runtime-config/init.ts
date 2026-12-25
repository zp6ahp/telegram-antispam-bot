import crypto from 'node:crypto';
import { kvSetNX } from '../store.ts';
import { getEnvFallback, encryptSecrets, parseAdminIdList, hashPassword } from '../config.ts';
import { CONFIG_KEY, normalizeDoc } from './doc.ts';
import { invalidateConfigCache } from './effective.ts';

export interface InitFirstConfigInput {
  password: string;
  adminIds: unknown;
  botToken?: string;
  botUsername?: string;
  botId?: number;
  updatedBy?: string;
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
  updatedBy = '',
}: InitFirstConfigInput): Promise<{ ok: true } | { ok: false; code: string }> {
  const env = getEnvFallback();
  const webhookSecret = env.webhookSecret || crypto.randomBytes(24).toString('hex');
  const secrets: Record<string, unknown> = {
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
    return { ok: false, code: 'api.setup.alreadyDone' };
  }
  invalidateConfigCache();
  return { ok: true };
}
