// @ts-check
import { NextResponse } from 'next/server';
import { checkPassword, makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { getConfig } from '@/lib/runtime-config';
import { NO_STORE, readJsonBody } from '@/lib/http';
import { getClientIp, getRateLimit, hitRateLimit, clearRateLimit } from '@/lib/rate-limit';
import { resolveRequestLocale, t } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FAILS = 10;
const FAIL_WINDOW_SEC = 600;

/** @param {Request} req */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const config = await getConfig();
  const passwordConfigured = config.adminPasswordSet || config.envAdminPasswordSet;
  if (!passwordConfigured) {
    const viaTelegram = Boolean(config.botToken && config.adminIds.length);
    const code = viaTelegram
      ? 'api.auth.passwordLoginNotConfiguredTelegram'
      : 'api.auth.passwordLoginNotConfiguredSetup';
    return apiError(locale, code, undefined, 503);
  }

  const failKey = `loginfail:${getClientIp(req)}`;
  if ((await getRateLimit(failKey)) >= MAX_FAILS) {
    return apiError(locale, 'api.auth.tooManyFails', undefined, 429);
  }

  const body = (await readJsonBody(req)) || {};

  if (!(await checkPassword(body?.password || ''))) {
    await hitRateLimit(failKey, FAIL_WINDOW_SEC);
    return apiError(locale, 'api.auth.wrongPassword', undefined, 401);
  }

  await clearRateLimit(failKey);

  const session = makeSession({
    uid: 0,
    name: t(locale, 'api.roleAdmin'),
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
