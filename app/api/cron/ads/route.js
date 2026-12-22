import { NextResponse } from 'next/server';
import { requireSharedSecret, NO_STORE } from '@/lib/api-auth';
import { getApi } from '@/lib/telegram';
import { processDueAds, recordCronHeartbeat } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function run(req) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const api = await getApi();
    const result = await processDueAds(api);
    await recordCronHeartbeat(result);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const message = String(err?.description || err?.message || err);
    await recordCronHeartbeat({ ok: false, error: message });
    return NextResponse.json({ ok: false, error: message }, { status: 500, headers: NO_STORE });
  }
}

export async function GET(req) {
  return run(req);
}

export async function POST(req) {
  return run(req);
}
