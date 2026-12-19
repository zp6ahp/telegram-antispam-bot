import { NextResponse } from 'next/server';
import { checkPassword, makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { kvDel, kvExpire, kvGet, kvIncr } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FAILS = 10;
const FAIL_WINDOW_SEC = 600;

export async function POST(req) {
  const { adminPassword } = getConfig();
  if (!adminPassword) {
    return NextResponse.json(
      { ok: false, error: 'Вход по паролю не настроен. Задайте переменную ADMIN_PASSWORD на Vercel.' },
      { status: 503 }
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
        { status: 429 }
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

  if (!checkPassword(body?.password || '')) {
    try {
      const n = await kvIncr(failKey);
      if (n === 1) await kvExpire(failKey, FAIL_WINDOW_SEC);
    } catch {
      /* ignore */
    }
    return NextResponse.json({ ok: false, error: 'Неверный пароль.' }, { status: 401 });
  }

  try {
    await kvDel(failKey);
  } catch {
    /* ignore */
  }

  const session = makeSession({ uid: 0, name: 'Администратор', global: true, via: 'password' });
  const res = NextResponse.json({ ok: true, user: publicUser(session) });
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
