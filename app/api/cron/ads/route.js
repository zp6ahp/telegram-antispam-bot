import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { getApi } from '@/lib/telegram';
import { processDueAds, recordCronHeartbeat } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

async function run(req) {
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403, headers: NO_STORE });
  }
  try {
    const api = await getApi();
    const result = await processDueAds(api);
    await recordCronHeartbeat(result);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    const message = String(error?.description || error?.message || error);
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
