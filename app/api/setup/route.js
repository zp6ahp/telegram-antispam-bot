import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { applyWebhook, removeWebhook, sanitizeTelegramError } from '@/lib/webhook-setup';
import { getConfig } from '@/lib/runtime-config';
import { storageConfigured } from '@/lib/config';
import { NO_STORE } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runSetup(req, dropPendingUpdates) {
  const locale = resolveRequestLocale(req);
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return apiError(locale, 'api.setup.secretInvalid', undefined, 403);
  }
  try {
    const config = await getConfig();
    const result = await applyWebhook({ dropPendingUpdates });
    const redis = storageConfigured();
    return NextResponse.json(
      {
        ok: true,
        ...result,
        storage: redis ? 'redis' : 'memory',
        warnings: [
          ...(redis ? [] : [t(locale, 'api.setup.warningRedis')]),
          ...(config.sources.botToken === 'none' ? [t(locale, 'api.setup.warningToken')] : []),
        ],
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    if (error?.code) return apiError(locale, error.code, error.params, 500);
    return NextResponse.json(
      { ok: false, error: sanitizeTelegramError(error) },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function GET(req) {
  return runSetup(req, false);
}

export async function POST(req) {
  let drop = false;
  try {
    const url = new URL(req.url);
    drop = url.searchParams.get('drop') === '1';
  } catch {
    /* ignore */
  }
  return runSetup(req, drop);
}

export async function DELETE(req) {
  const locale = resolveRequestLocale(req);
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return apiError(locale, 'api.setup.secretWrong', undefined, 403);
  }
  try {
    await removeWebhook();
    return NextResponse.json({ ok: true, webhook: 'removed' }, { headers: NO_STORE });
  } catch (error) {
    if (error?.code) return apiError(locale, error.code, error.params, 500);
    return NextResponse.json(
      { ok: false, error: sanitizeTelegramError(error) },
      { status: 500, headers: NO_STORE }
    );
  }
}
