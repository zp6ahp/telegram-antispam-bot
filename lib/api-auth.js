import { NextResponse } from 'next/server';
import { getSession, getRequestSecret, checkSharedSecret } from './auth.js';
import { NO_STORE } from './http.js';

export { NO_STORE } from './http.js';

export function jsonError(error, status, extra = {}) {
  return NextResponse.json({ ok: false, error, ...extra }, { status, headers: NO_STORE });
}

/** Требует авторизованную сессию. */
export async function requireSession(req, { fresh = false } = {}) {
  const session = await getSession(req, { fresh });
  if (!session) return { error: jsonError('Не авторизован.', 401) };
  return { session };
}

/** Требует глобального администратора бота (ADMIN_IDS / пароль). */
export async function requireGlobalAdmin(req, message = 'Доступно только администраторам бота.', { fresh = false } = {}) {
  const { session, error } = await requireSession(req, { fresh });
  if (error) return { error };
  if (!session.global) return { error: jsonError(message, 403) };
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
