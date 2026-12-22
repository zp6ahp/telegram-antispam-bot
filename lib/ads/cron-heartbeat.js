import { getJSON, setJSON, withLock } from '../store.js';

const CRON_HEARTBEAT_KEY = 'cron:ads:last';

export async function recordCronHeartbeat(result = {}) {
  try {
    return await withLock('lock:cron:heartbeat', async () => {
      const prev = await getCronHeartbeat();
      const entry = {
        at: Date.now(),
        ok: result.ok !== false,
        sent: Number(result.sent) || 0,
        failed: Number(result.failed) || 0,
        skipped: Number(result.skipped) || 0,
        recovered: Number(result.recovered) || 0,
        deleted: Number(result.deleted) || 0,
        locked: Boolean(result.locked),
        error: result.error ? String(result.error).slice(0, 300) : '',
        runs: (Number(prev?.runs) || 0) + 1,
      };
      await setJSON(CRON_HEARTBEAT_KEY, entry, 30 * 24 * 3600);
      return entry;
    });
  } catch {
    return null;
  }
}

export async function getCronHeartbeat() {
  const raw = await getJSON(CRON_HEARTBEAT_KEY, null);
  return raw && typeof raw === 'object' ? raw : null;
}
