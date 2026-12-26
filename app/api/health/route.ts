import { NextResponse } from 'next/server';
import { getCronHeartbeat } from '@/lib/ads';
import { NO_STORE } from '@/lib/http';
import { reportCronHealthAlert } from '@/lib/observability';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Публичный health-check для внешнего мониторинга (без секретов).
 * Возвращает 503, если cron-сердцебиение устарело или последний запуск завершился ошибкой.
 */
export async function GET() {
  const now = Date.now();
  const staleAfterMs = Math.max(10000, Number(process.env.HEALTH_CRON_STALE_MS || 150000));
  let heartbeat = null;
  try {
    heartbeat = await getCronHeartbeat();
  } catch {
    return NextResponse.json({ ok: false, error: 'storage_unavailable', now }, { status: 503, headers: NO_STORE });
  }
  const ageMs = heartbeat?.at ? Math.max(0, now - heartbeat.at) : null;
  const stale = ageMs === null || ageMs > staleAfterMs;
  const lastOk = heartbeat ? heartbeat.ok !== false : null;
  const ok = !stale && lastOk !== false;
  const cron = {
    stale,
    lastOk,
    ageMs,
    runs: heartbeat?.runs ?? 0,
    legacyAuth: Boolean(heartbeat?.legacyAuth),
  };
  if (!ok) await reportCronHealthAlert(cron, now);
  return NextResponse.json({ ok, cron, now }, { status: ok ? 200 : 503, headers: NO_STORE });
}
