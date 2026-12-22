import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { NO_STORE } from '@/lib/http';
import { runCaptchaCron } from '@/lib/cron/run-captcha-cron';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCron(req) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const result = await runCaptchaCron();
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.description || err?.message || String(err) },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function GET(req) {
  return runCron(req);
}

export async function POST(req) {
  return runCron(req);
}
