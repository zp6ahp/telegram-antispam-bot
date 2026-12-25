import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { NO_STORE } from '@/lib/http';
import { runCaptchaCron } from '@/lib/cron/run-captcha-cron';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
async function runCron(req: Request) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const result = await runCaptchaCron();
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    console.error('[cron] captcha run error:', errorMessage(err));
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

/** @param {Request} req */
export async function GET(req: Request) {
  return runCron(req);
}

/** @param {Request} req */
export async function POST(req: Request) {
  return runCron(req);
}
