// @ts-check
import { getJSON, setJSON, kvDel, withLock } from '../store.js';
import { AD_DELETIONS_KEY } from '../ads/keys.js';

/** Атомарно преобразует очередь автоудалений рекламы (null — удалить запись). */
/** @param {(entry: any) => any} transform @returns {Promise<void>} */
export async function updateAdDeletions(transform) {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON(AD_DELETIONS_KEY, []);
    if (!Array.isArray(raw) || !raw.length) return;
    let changed = false;
    /** @type {any[]} */
    const next = [];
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
