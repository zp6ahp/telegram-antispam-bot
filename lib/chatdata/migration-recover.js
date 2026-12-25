// @ts-check
import { getJSON, setJSON, kvDel, withLock } from '../store.js';
import { migrationMarkerKey, migrationSnapshotKey } from './chat-keys.js';
import { rollbackMigration } from './migration-rollback.js';

const MARKER_TTL_SEC = 24 * 3600;
const MAX_MARKER_ERRORS = 20;

/**
 * Повторно запускает откат миграции по маркеру `rollbackIncomplete` и снимку.
 * Безопасно вызывать повторно: при успехе снимок удаляется, маркер помечается
 * `recoveredAt`; при ошибке отчёт обновляется, снимок остаётся для следующей попытки.
 * @param {any} oldChatId
 * @param {{ rollbackFn?: any }} [options]
 * @returns {Promise<any>}
 */
export async function recoverIncompleteMigration(oldChatId, { rollbackFn = rollbackMigration } = {}) {
  const oldId = String(oldChatId);
  const markerKey = migrationMarkerKey(oldId);
  const snapshotKey = migrationSnapshotKey(oldId);
  return withLock(`lock:migrate:${oldId}`, async () => {
    const marker = await getJSON(markerKey, null);
    if (!marker || typeof marker !== 'object') {
      return { ok: false, error: 'Маркер миграции не найден.' };
    }
    if (!marker.rollbackIncomplete) {
      return { ok: false, error: 'Незавершённый откат миграции не требуется.' };
    }
    const snapshot = await getJSON(snapshotKey, null);
    if (!snapshot || typeof snapshot !== 'object') {
      return { ok: false, error: 'Снимок миграции не найден — восстановление невозможно.' };
    }
    /** @type {{ ok: boolean, errors: any[] }} */
    let report;
    try {
      const result = await rollbackFn(snapshot);
      if (result && typeof result === 'object') {
        report = { ok: Boolean(result.ok), errors: Array.isArray(result.errors) ? result.errors : [] };
      } else {
        report = {
          ok: false,
          errors: [{ operation: 'rollback', target: `${oldId}->${marker.to}`, error: 'Пустой отчёт отката' }],
        };
      }
    } catch (error) {
      report = {
        ok: false,
        errors: [
          {
            operation: 'rollback',
            target: `${oldId}->${marker.to}`,
            error: String(/** @type {any} */ (error)?.message || error).slice(0, 300),
          },
        ],
      };
    }
    const errors = report.errors.slice(0, MAX_MARKER_ERRORS);
    const updated = {
      ...marker,
      rollbackIncomplete: !report.ok,
      rollback: { ok: report.ok, errors },
      ...(report.ok ? { recoveredAt: Date.now() } : { recoveryFailedAt: Date.now() }),
    };
    await setJSON(markerKey, updated, MARKER_TTL_SEC);
    if (report.ok) {
      try {
        await kvDel(snapshotKey);
      } catch {
        /* ignore cleanup failure */
      }
      return { ok: true, recovered: true, marker: updated };
    }
    console.error('[chatdata] migration recovery failed:', oldId, JSON.stringify(errors));
    return { ok: false, marker: updated, errors };
  });
}
