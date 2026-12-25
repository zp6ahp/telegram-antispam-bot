// @ts-check
import { getSession, getRequestSecret, checkSharedSecret } from './auth.ts';
import { resolveRequestLocale } from './i18n/index.js';
import { apiError } from './api-response.js';

export { NO_STORE } from './http.js';

/**
 * Требует авторизованную сессию.
 * @param {Request} req
 * @param {{ fresh?: boolean }} [options]
 * @returns {Promise<{ session?: any, error?: Response }>}
 */
export async function requireSession(req, { fresh = false } = {}) {
  const session = await getSession(req, { fresh });
  if (!session) {
    return { error: apiError(resolveRequestLocale(req), 'api.unauthorized', undefined, 401) };
  }
  return { session };
}

/**
 * Требует глобального администратора бота (ADMIN_IDS / пароль). Код ошибки переводится здесь же.
 * @param {Request} req
 * @param {string} [code]
 * @param {{ fresh?: boolean }} [options]
 * @returns {Promise<{ session?: any, error?: Response }>}
 */
export async function requireGlobalAdmin(req, code = 'api.globalOnly', { fresh = false } = {}) {
  const { session, error } = await requireSession(req, { fresh });
  if (error) return { error };
  if (!session.global) {
    return { error: apiError(resolveRequestLocale(req), code || 'api.globalOnly', undefined, 403) };
  }
  return { session };
}

/**
 * Проверяет общий секрет для cron/setup-эндпоинтов (?secret=… или Authorization: Bearer).
 * @param {Request} req
 */
export async function requireSharedSecret(req) {
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return { error: apiError(resolveRequestLocale(req), 'api.forbidden', undefined, 403) };
  }
  return {};
}

/**
 * @param {unknown} value
 * @returns {string|null}
 */
export function parseChatId(value) {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}
