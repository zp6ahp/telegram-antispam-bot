// @ts-check
import { NextResponse } from 'next/server';
import {
  validateInitData,
  sessionFromTelegramUser,
  serializeSessionCookie,
  publicUser,
} from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';
import { NO_STORE, readJsonBody } from '@/lib/http';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Вход в панель через Telegram Mini App: клиент присылает initData,
 * подписанный Telegram, сервер проверяет подпись и выдаёт HttpOnly-cookie сессию.
 */
/** @param {Request} req */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const body = (await readJsonBody(req)) || {};

  if (!body?.initData) {
    return apiError(locale, 'api.auth.telegramInitDataRequired', undefined, 400);
  }

  const config = await getConfig();
  if (!config.botToken) {
    return apiError(locale, 'api.auth.tokenNotConfigured', undefined, 503);
  }

  const user = await validateInitData(String(body.initData));
  if (!user) {
    return apiError(locale, 'api.auth.telegramValidationFailed', undefined, 401);
  }

  const session = sessionFromTelegramUser(user, config);
  const res = NextResponse.json(
    { ok: true, user: publicUser({ ...session, global: config.adminIds.includes(user.id) }) },
    { headers: NO_STORE }
  );
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
