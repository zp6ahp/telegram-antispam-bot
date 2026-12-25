import { NextResponse } from 'next/server';
import { requireSharedSecret, NO_STORE } from '@/lib/api-auth';
import { getApi } from '@/lib/telegram';
import { processDueAds, recordCronHeartbeat } from '@/lib/ads';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function run(req: Request, allowLegacyQuery: boolean) {
  const { error } = await requireSharedSecret(req, { allowLegacyQuery });
  if (error) return error;
  try {
    const api = await getApi();
    const result = await processDueAds(api);
    await recordCronHeartbeat(result);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (err) {
    const message = errorMessage(err);
    logger.error('[cron] ads run error:', message);
    await recordCronHeartbeat({ ok: false, error: message });
    return apiError(resolveRequestLocale(req), 'api.cron.runFailed', undefined, 500);
  }
}

/** POST /api/cron/ads — отправка постов по расписанию и автоудаления; секрет в заголовке. */
export async function POST(req: Request) {
  return run(req, true);
}

/** @deprecated GET оставлен для совместимости со старыми cron-job.org заданиями (до CRON_LEGACY_QUERY=0). */
export async function GET(req: Request) {
  return run(req, true);
}
