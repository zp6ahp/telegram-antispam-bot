import { NextResponse } from 'next/server';
import { requireSharedSecret, NO_STORE } from '@/lib/api-auth';
import { getApi } from '@/lib/telegram';
import { processDueAds, recordCronHeartbeat } from '@/lib/ads';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
async function run(req: Request) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const api = await getApi();
    const result = await processDueAds(api);
    await recordCronHeartbeat(result);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const e = (err as any);
    const message = String(e?.description || e?.message || err);
    console.error('[cron] ads run error:', message);
    await recordCronHeartbeat({ ok: false, error: message });
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

/** @param {Request} req */
export async function GET(req: Request) {
  return run(req);
}

/** @param {Request} req */
export async function POST(req: Request) {
  return run(req);
}
