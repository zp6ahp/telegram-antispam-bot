import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { NO_STORE } from '@/lib/http';
import { runCaptchaCron } from '@/lib/cron/run-captcha-cron';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger.ts';
import { flushObservabilityMetrics } from '@/lib/observability';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCron(req: Request, allowLegacyQuery: boolean) {
  const auth = await requireSharedSecret(req, { allowLegacyQuery });
  if (auth.error) return auth.error;
  const cronAuth = auth.legacy ? 'legacy' : 'header';
  try {
    const result = await runCaptchaCron();
    await flushObservabilityMetrics({ cronAuth, cronSource: 'captcha', botDeleted: result.botDeleted });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const message = errorMessage(err);
    logger.error('[cron] captcha run error:', message);
    await flushObservabilityMetrics({ cronAuth, cronSource: 'captcha', error: message });
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

/** POST /api/cron — очистка просроченных капч; секрет в заголовке. */
export async function POST(req: Request) {
  return runCron(req, true);
}

/** @deprecated GET оставлен для совместимости со старыми cron-job.org заданиями (до CRON_LEGACY_QUERY=0). */
export async function GET(req: Request) {
  return runCron(req, true);
}
