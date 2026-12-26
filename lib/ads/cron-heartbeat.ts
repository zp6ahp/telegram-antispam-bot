import type { AsbCronHeartbeat } from '@/types/domain.ts';
import { getJSON, setJSON, withLock } from '../store.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';
import { logger } from '../logger.ts';

const CRON_HEARTBEAT_KEY = 'cron:ads:last';
export const SKIPPED_ALERT_THRESHOLD = 3;

export async function recordCronHeartbeat(result: Partial<AsbCronHeartbeat> = {}): Promise<AsbCronHeartbeat | null> {
  try {
    return await withLock('lock:cron:heartbeat', async () => {
      const prev = await getCronHeartbeat();
      const locked = Boolean(result.locked);
      const skipped = locked ? 0 : Number(result.skipped) || 0;
      const recovered = Number(result.recovered) || 0;
      const prevConsecutive = Number(prev?.consecutiveSkipped) || 0;
      const consecutiveSkipped = locked
        ? prevConsecutive
        : skipped > 0
          ? prevConsecutive + 1
          : 0;
      const alert =
        consecutiveSkipped >= SKIPPED_ALERT_THRESHOLD
          ? t(DEFAULT_LOCALE, 'api.ads.duplicateSkippedAlert', { n: consecutiveSkipped })
          : '';
      const entry: AsbCronHeartbeat = {
        at: Date.now(),
        ok: result.ok !== false,
        sent: Number(result.sent) || 0,
        failed: Number(result.failed) || 0,
        skipped,
        recovered,
        recoveredTotal: (Number(prev?.recoveredTotal) || 0) + recovered,
        skippedTotal: (Number(prev?.skippedTotal) || 0) + skipped,
        consecutiveSkipped,
        alert,
        deleted: Number(result.deleted) || 0,
        locked,
        error: result.error ? String(result.error).slice(0, 300) : '',
        runs: (Number(prev?.runs) || 0) + 1,
        legacyAuth: Boolean(result.legacyAuth),
      };
      await setJSON(CRON_HEARTBEAT_KEY, entry, 30 * 24 * 3600);
      if (alert) logger.warn('[ads] cron heartbeat alert:', alert);
      return entry;
    });
  } catch {
    return null;
  }
}

export async function getCronHeartbeat(): Promise<AsbCronHeartbeat | null> {
  const raw = await getJSON(CRON_HEARTBEAT_KEY, null);
  return raw && typeof raw === 'object' ? (raw as AsbCronHeartbeat) : null;
}
