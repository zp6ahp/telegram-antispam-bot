import { NextResponse } from 'next/server';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { getCronHeartbeat } from '@/lib/ads';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Статус последнего запуска cron рекламы (только глобальные админы). */
export async function GET(req: Request) {
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const cron = await getCronHeartbeat();
    return NextResponse.json({ ok: true, cron, serverNow: Date.now() }, { headers: NO_STORE });
  } catch (err) {
    logger.error('[cron] status read error:', errorMessage(err));
    return apiError(resolveRequestLocale(req), 'api.cron.readFailed', undefined, 500);
  }
}
