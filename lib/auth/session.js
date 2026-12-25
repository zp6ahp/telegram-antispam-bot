// @ts-check
import { getConfig, isGlobalAdminInConfig } from '../runtime-config.js';
import { COOKIE_NAME, parseCookies, readSessionPayload } from './session-token.js';
import { isSessionRevoked } from './session-revoke.js';
import { DEFAULT_LOCALE, t } from '../i18n/index.js';

export {
  makeSession,
  serializeSessionCookie,
  clearSessionCookie,
  parseCookies,
} from './session-token.js';
export { revokeSession } from './session-revoke.js';

/**
 * Проверяет подписанную cookie-сессию.
 * Права (global) и актуальность версии авторизации вычисляются по текущей
 * конфигурации, а не берутся из cookie — изменение ADMIN_IDS или смена пароля
 * действуют немедленно.
 * @param {Request} req
 * @param {{ fresh?: boolean }} [options]
 * @returns {Promise<AsbSession | null>}
 */
export async function getSession(req, { fresh = false } = {}) {
  const cookies = parseCookies(req.headers.get('cookie'));
  const payload = readSessionPayload(cookies[COOKIE_NAME]);
  if (!payload) return null;

  if (await isSessionRevoked(payload.sid, { fresh, exp: payload.exp })) return null;

  const config = await getConfig();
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
