import { NextResponse } from 'next/server';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { getCronHeartbeat } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Статус последнего запуска cron рекламы (только глобальные админы). */
export async function GET(req) {
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const cron = await getCronHeartbeat();
    return NextResponse.json({ ok: true, cron, serverNow: Date.now() }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: String(err?.message || err) },
      { status: 500, headers: NO_STORE }
    );
  }
}
