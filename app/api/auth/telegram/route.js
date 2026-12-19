import { NextResponse } from 'next/server';
import {
  validateInitData,
  sessionFromTelegramUser,
  serializeSessionCookie,
  publicUser,
} from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Вход в панель через Telegram Mini App: клиент присылает initData,
 * подписанный Telegram, сервер проверяет подпись и выдаёт HttpOnly-cookie сессию.
 */
export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (!body?.initData) {
    return NextResponse.json(
      { ok: false, error: 'Нужен initData Telegram Mini App. Откройте панель через кнопку в боте.' },
      { status: 400, headers: NO_STORE }
    );
  }

  const config = await getConfig();
  if (!config.botToken) {
    return NextResponse.json(
      { ok: false, error: 'Токен бота ещё не настроен в панели.' },
      { status: 503, headers: NO_STORE }
    );
  }

  const user = await validateInitData(String(body.initData));
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Не удалось проверить данные Telegram. Откройте панель через кнопку в боте.' },
      { status: 401, headers: NO_STORE }
    );
  }

  const session = sessionFromTelegramUser(user, config);
  const res = NextResponse.json({ ok: true, user: publicUser({ ...session, global: config.adminIds.includes(user.id) }) }, { headers: NO_STORE });
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
