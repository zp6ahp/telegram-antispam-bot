import type { AsbSession } from '@/types/domain.ts';
import { getConfig, isGlobalAdminInConfig } from '../runtime-config.ts';
import { COOKIE_NAME, parseCookies, readSessionPayload } from './session-token.ts';
import { isSessionRevoked } from './session-revoke.ts';
import { DEFAULT_LOCALE, t } from '../i18n/index.ts';

export {
  makeSession,
  serializeSessionCookie,
  clearSessionCookie,
  parseCookies,
} from './session-token.ts';
export { revokeSession } from './session-revoke.ts';

/**
 * Проверяет подписанную cookie-сессию.
 * Права (global) и актуальность версии авторизации вычисляются по текущей
 * конфигурации, а не берутся из cookie — изменение ADMIN_IDS или смена пароля
 * действуют немедленно.
 */
export async function getSession(
  req: Request,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<AsbSession | null> {
  const cookies = parseCookies(req.headers.get('cookie'));
  const payload = readSessionPayload(cookies[COOKIE_NAME]);
  if (!payload) return null;

  if (await isSessionRevoked(payload.sid, { fresh, exp: payload.exp })) return null;

  const config = await getConfig({ fresh });
  if ((Number(payload.av) || 0) !== Number(config.authVersion || 1)) return null;

  let global = false;
  if (payload.via === 'password') {
    if (!config.adminPasswordSet && !config.envAdminPasswordSet) return null;
    global = true;
  } else {
    global = isGlobalAdminInConfig(config, payload.uid);
  }

  return {
    uid: Number(payload.uid) || 0,
    name: payload.name || t(DEFAULT_LOCALE, 'common.user'),
    via: payload.via || 'telegram',
    av: payload.av,
    sid: payload.sid,
    exp: payload.exp,
    global,
  };
}
