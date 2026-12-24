import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { NO_STORE } from '@/lib/http';
import { runCaptchaCron } from '@/lib/cron/run-captcha-cron';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCron(req) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const result = await runCaptchaCron();
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    console.error('[cron] captcha run error:', err?.message || err);
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

export async function GET(req) {
  return runCron(req);
}

export async function POST(req) {
  return runCron(req);
}
