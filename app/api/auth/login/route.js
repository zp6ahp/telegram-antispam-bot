import { NextResponse } from 'next/server';
import { checkPassword, makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';
import { NO_STORE, readJsonBody } from '@/lib/http';
import { getClientIp, getRateLimit, hitRateLimit, clearRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const failKey = `loginfail:${getClientIp(req)}`;
  if ((await getRateLimit(failKey)) >= MAX_FAILS) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много неудачных попыток входа. Попробуйте через 10 минут.' },
      { status: 429, headers: NO_STORE }
    );
  }

  const body = (await readJsonBody(req)) || {};

  if (!(await checkPassword(body?.password || ''))) {
    await hitRateLimit(failKey, FAIL_WINDOW_SEC);
    return NextResponse.json({ ok: false, error: 'Неверный пароль.' }, { status: 401, headers: NO_STORE });
  }

  await clearRateLimit(failKey);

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
