import { NextResponse } from 'next/server';
import { checkPassword, makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';
import { kvDel, kvExpire, kvGet, kvIncr } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_FAILS = 10;
const FAIL_WINDOW_SEC = 600;

export async function POST(req) {
  const config = await getConfig();
  const passwordConfigured = config.adminPasswordSet || config.envAdminPasswordSet;
  if (!passwordConfigured) {
    const viaTelegram = Boolean(config.botToken && config.adminIds.length);
    return NextResponse.json(
      {
        ok: false,
        error: viaTelegram
          ? 'Вход по паролю не настроен. Откройте панель через Telegram: /admin в личном чате с ботом.'
          : 'Вход по паролю не настроен. Выполните первичную настройку панели.',
      },
      { status: 503, headers: NO_STORE }
    );
  }

  const ip =
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  const failKey = `loginfail:${ip}`;

  try {
    const fails = Number(await kvGet(failKey)) || 0;
    if (fails >= MAX_FAILS) {
      return NextResponse.json(
        { ok: false, error: 'Слишком много неудачных попыток входа. Попробуйте через 10 минут.' },
        { status: 429, headers: NO_STORE }
      );
    }
  } catch {
    /* если хранилище недоступно — не блокируем вход, просто продолжаем */
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (!(await checkPassword(body?.password || ''))) {
    try {
      const n = await kvIncr(failKey);
      if (n === 1) await kvExpire(failKey, FAIL_WINDOW_SEC);
    } catch {
      /* ignore */
    }
    return NextResponse.json({ ok: false, error: 'Неверный пароль.' }, { status: 401, headers: NO_STORE });
  }

  try {
    await kvDel(failKey);
  } catch {
    /* ignore */
  }

  const session = makeSession({
    uid: 0,
    name: 'Администратор',
    via: 'password',
    authVersion: config.authVersion,
  });
  const res = NextResponse.json(
    { ok: true, user: publicUser({ ...session, global: true }) },
    { headers: NO_STORE }
  );
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
