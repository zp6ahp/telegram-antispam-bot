import type { AsbAdDeletionEntry } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { AD_DELETIONS_KEY } from '../ads/keys.ts';

/** Атомарно преобразует очередь автоудалений рекламы (null — удалить запись). */
export async function updateAdDeletions(
  transform: (entry: AsbAdDeletionEntry) => AsbAdDeletionEntry | null
): Promise<void> {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON<AsbAdDeletionEntry[]>(AD_DELETIONS_KEY, []);
    if (!Array.isArray(raw) || !raw.length) return;
    let changed = false;
    const next: AsbAdDeletionEntry[] = [];
    for (const entry of raw) {
      const mapped = transform(entry);
      if (mapped !== entry) changed = true;
      if (mapped) next.push(mapped);
    }
    if (!changed) return;
    if (next.length) await setJSON(AD_DELETIONS_KEY, next);
    else await kvDel(AD_DELETIONS_KEY);
  });
}
