import type { AsbRuntimeConfig, AsbSession, AsbTelegramUser } from '@/types/domain.ts';
import crypto from 'node:crypto';
import { safeEqualStr } from '../config.ts';
import { getConfig } from '../runtime-config.ts';
import { fullName } from '../format.ts';
import { makeSession } from './session.ts';

/**
 * Проверяет подпись initData из Telegram WebApp (Mini App).
 * Документация: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function validateInitData(initData: unknown): Promise<AsbTelegramUser | null> {
  const { botToken } = await getConfig();
  if (!botToken || !initData || typeof initData !== 'string') return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const pairs: [string, string][] = [];
  for (const [key, value] of params.entries()) pairs.push([key, value]);
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!safeEqualStr(hash.toLowerCase(), computed)) return null;

  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = Date.now() / 1000;
  if (!authDate || nowSec - authDate > 24 * 3600 || authDate > nowSec + 60) return null;

  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !user.id) return null;
    return user as AsbTelegramUser;
  } catch {
    return null;
  }
}

export function sessionFromTelegramUser(
  user: AsbTelegramUser,
  config: AsbRuntimeConfig
): AsbSession {
  return makeSession({
    uid: user.id,
    name: fullName(user),
    via: 'telegram',
    authVersion: config.authVersion,
  });
}
