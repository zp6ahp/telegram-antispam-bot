import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getCronHeartbeat } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Статус последнего запуска cron рекламы (только глобальные админы). */
export async function GET(req) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  if (!session.global) {
    return NextResponse.json(
      { ok: false, error: 'Доступно только администраторам бота.' },
      { status: 403, headers: NO_STORE }
    );
  }
  try {
    const cron = await getCronHeartbeat();
    return NextResponse.json({ ok: true, cron, serverNow: Date.now() }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: String(error?.message || error) },
      { status: 500, headers: NO_STORE }
    );
  }
}
