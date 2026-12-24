import { NextResponse } from 'next/server';
import {
  validateInitData,
  sessionFromTelegramUser,
  serializeSessionCookie,
  publicUser,
} from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';
import { NO_STORE, readJsonBody } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Вход в панель через Telegram Mini App: клиент присылает initData,
 * подписанный Telegram, сервер проверяет подпись и выдаёт HttpOnly-cookie сессию.
 */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const body = (await readJsonBody(req)) || {};

  if (!body?.initData) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.auth.telegramInitDataRequired') },
      { status: 400, headers: NO_STORE }
    );
  }

  const config = await getConfig();
  if (!config.botToken) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.auth.tokenNotConfigured') },
      { status: 503, headers: NO_STORE }
    );
  }

  const user = await validateInitData(String(body.initData));
  if (!user) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.auth.telegramValidationFailed') },
      { status: 401, headers: NO_STORE }
    );
  }

  const session = sessionFromTelegramUser(user, config);
  const res = NextResponse.json(
    { ok: true, user: publicUser({ ...session, global: config.adminIds.includes(user.id) }) },
    { headers: NO_STORE }
  );
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
