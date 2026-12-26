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

async function runCron(req: Request) {
  const auth = await requireSharedSecret(req);
  if (auth.error) return auth.error;
  try {
    const result = await runCaptchaCron();
    await flushObservabilityMetrics({ cronAuth: 'header', cronSource: 'captcha', botDeleted: result.botDeleted });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const message = errorMessage(err);
    logger.error('[cron] captcha run error:', message);
    await flushObservabilityMetrics({ cronAuth: 'header', cronSource: 'captcha', error: message });
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

/** POST /api/cron — очистка просроченных капч; секрет в заголовке X-Cron-Secret. */
export async function POST(req: Request) {
  return runCron(req);
}
