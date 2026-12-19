import { NextResponse } from 'next/server';
import {
  validateInitData,
  sessionFromTelegramUser,
  serializeSessionCookie,
  publicUser,
} from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
      { status: 400 }
    );
  }

  const user = validateInitData(String(body.initData));
  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Не удалось проверить данные Telegram. Откройте панель через кнопку в боте.' },
      { status: 401 }
    );
  }

  const session = sessionFromTelegramUser(user);
  const res = NextResponse.json({ ok: true, user: publicUser(session) });
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
