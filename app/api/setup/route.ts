import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { applyWebhook, removeWebhook, sanitizeTelegramError } from '@/lib/webhook-setup';
import { storageConfigured } from '@/lib/config';
import { NO_STORE } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * @param {Request} req
 * @param {boolean} dropPendingUpdates
 */
async function runSetup(req: Request, dropPendingUpdates: boolean) {
  const locale = resolveRequestLocale(req);
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return apiError(locale, 'api.setup.secretInvalid', undefined, 403);
  }
  try {
    const result = await applyWebhook({ dropPendingUpdates });
    const redis = storageConfigured();
    return NextResponse.json(
      {
        ok: true,
        ...result,
        storage: redis ? 'redis' : 'memory',
        warnings: redis ? [] : [t(locale, 'api.setup.warningRedis')],
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    const e = error && typeof error === 'object' ? (error as { code?: string; params?: Record<string, unknown> }) : {};
    if (e.code) return apiError(locale, e.code, e.params, 500);
    return NextResponse.json(
      { ok: false, error: sanitizeTelegramError(error) },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** @param {Request} req */
export async function GET(req: Request) {
  return runSetup(req, false);
}

/** @param {Request} req */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const drop = url.searchParams.get('drop') === '1';
  return runSetup(req, drop);
}

/** @param {Request} req */
export async function DELETE(req: Request) {
  const locale = resolveRequestLocale(req);
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return apiError(locale, 'api.setup.secretWrong', undefined, 403);
  }
  try {
    await removeWebhook();
    return NextResponse.json({ ok: true, webhook: 'removed' }, { headers: NO_STORE });
  } catch (error) {
    const e = error && typeof error === 'object' ? (error as { code?: string; params?: Record<string, unknown> }) : {};
    if (e.code) return apiError(locale, e.code, e.params, 500);
    return NextResponse.json(
      { ok: false, error: sanitizeTelegramError(error) },
      { status: 500, headers: NO_STORE }
    );
  }
}
