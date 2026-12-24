import { NextResponse } from 'next/server';
import { getConfig, isSetupRequired } from '@/lib/runtime-config';
import { makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { NO_STORE, readJsonBody } from '@/lib/http';
import { getClientIp, hitRateLimit } from '@/lib/rate-limit';
import { validateSetupInput } from '@/lib/setup/validation';
import { completeSetup } from '@/lib/setup/complete';
import { resolveRequestLocale, t } from '@/lib/i18n';
import { localizeWebhookResult } from '@/lib/webhook-setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ATTEMPTS = 20;
const WINDOW_SEC = 600;

/**
 * Первичная настройка панели. Доступна только пока не настроен ни один способ входа.
 * Ключ конфигурации занимается атомарно (SET NX), поэтому два одновременных
 * запроса не смогут оба создать владельца.
 */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const config = await getConfig();
  if (!isSetupRequired(config)) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.setup.alreadyDone') },
      { status: 409, headers: NO_STORE }
    );
  }

  const rateKey = `setuprate:${getClientIp(req)}`;
  const attempts = await hitRateLimit(rateKey, WINDOW_SEC);
  if (attempts > MAX_ATTEMPTS) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.setup.tooMany') },
      { status: 429, headers: NO_STORE }
    );
  }

  const body = await readJsonBody(req);
  const validated = await validateSetupInput(body);
  if (!validated.ok) {
    return NextResponse.json(
      { ok: false, error: t(locale, validated.code, validated.params) },
      { status: validated.status, headers: NO_STORE }
    );
  }

  const completed = await completeSetup(validated.data, {
    updatedBy: t(locale, 'api.roleSetup'),
  });
  if (!completed.ok) {
    if (completed.cause) console.error('[setup/init] error:', completed.cause?.message || completed.cause);
    return NextResponse.json(
      { ok: false, error: t(locale, completed.code, completed.params) },
      { status: completed.status, headers: NO_STORE }
    );
  }

  const { freshConfig } = completed;
  const webhookResult = localizeWebhookResult(completed.webhookResult, locale);
  const session = makeSession({
    uid: 0,
    name: t(locale, 'api.roleAdmin'),
    via: 'password',
    authVersion: freshConfig.authVersion,
  });
  const res = NextResponse.json(
    { ok: true, user: publicUser({ ...session, global: true }), webhookResult },
    { headers: NO_STORE }
  );
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
