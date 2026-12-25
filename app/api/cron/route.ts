import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { NO_STORE } from '@/lib/http';
import { runCaptchaCron } from '@/lib/cron/run-captcha-cron';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/cron — очистка просроченных капч; секрет только в заголовке. */
export async function POST(req: Request) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const result = await runCaptchaCron();
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    logger.error('[cron] captcha run error:', errorMessage(err));
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}
