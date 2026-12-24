import { NextResponse } from 'next/server';
import { getSession, getRequestSecret, checkSharedSecret } from './auth.js';
import { NO_STORE } from './http.js';
import { resolveRequestLocale, t } from './i18n/index.js';

export { NO_STORE } from './http.js';

export function jsonError(error, status, extra = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status, headers: NO_STORE });
}

/** Требует авторизованную сессию. */
export async function requireSession(req, { fresh = false } = {}) {
  const session = await getSession(req, { fresh });
  if (!session) {
    return { error: jsonError(t(resolveRequestLocale(req), 'api.unauthorized'), 401) };
  }
  return { session };
}

/** Требует глобального администратора бота (ADMIN_IDS / пароль). */
export async function requireGlobalAdmin(req, message = '', { fresh = false } = {}) {
  const { session, error } = await requireSession(req, { fresh });
  if (error) return { error };
  if (!session.global) {
    const localized = message || t(resolveRequestLocale(req), 'api.globalOnly');
    return { error: jsonError(localized, 403) };
  }
  return { session };
}

/** Проверяет общий секрет для cron/setup-эндпоинтов (?secret=… или Authorization: Bearer). */
export async function requireSharedSecret(req) {
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return { error: jsonError('forbidden', 403) };
  }
  return {};
}

export function parseChatId(value) {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}
