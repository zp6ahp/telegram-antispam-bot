import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { migrationMarkerKey, migrationSnapshotKey } from './chat-keys.ts';
import { rollbackMigration } from './migration-rollback.ts';
import type { MigrationReport, MigrationRollbackError } from './migration-marker.ts';
import type { MigrationSnapshot } from './migration-snapshot.ts';
import type { AsbChatId } from '@/types/domain.ts';

interface RecoveryMarker {
  from?: unknown;
  to?: unknown;
  startedAt?: unknown;
  failedAt?: unknown;
  error?: unknown;
  rollbackIncomplete?: boolean;
  rollback?: MigrationReport;
  recoveredAt?: number;
  recoveryFailedAt?: number;
  [key: string]: unknown;
}

const MARKER_TTL_SEC = 24 * 3600;
const MAX_MARKER_ERRORS = 20;

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (message) return String(message);
  }
  return String(error);
}

/**
 * Повторно запускает откат миграции по маркеру `rollbackIncomplete` и снимку.
 * Безопасно вызывать повторно: при успехе снимок удаляется, маркер помечается
 * `recoveredAt`; при ошибке отчёт обновляется, снимок остаётся для следующей попытки.
 */
export async function recoverIncompleteMigration(
  oldChatId: AsbChatId,
  { rollbackFn = rollbackMigration }: { rollbackFn?: (snapshot: MigrationSnapshot) => Promise<unknown> } = {}
): Promise<Record<string, unknown>> {
  const oldId = String(oldChatId);
  const markerKey = migrationMarkerKey(oldId);
  const snapshotKey = migrationSnapshotKey(oldId);
  return withLock(`lock:migrate:${oldId}`, async () => {
    const marker = await getJSON<RecoveryMarker>(markerKey, null);
    if (!marker || typeof marker !== 'object') {
      return { ok: false, error: 'Маркер миграции не найден.' };
    }
    if (!marker.rollbackIncomplete) {
      return { ok: false, error: 'Незавершённый откат миграции не требуется.' };
    }
    const snapshot = await getJSON<MigrationSnapshot>(snapshotKey, null);
    if (!snapshot || typeof snapshot !== 'object') {
      return { ok: false, error: 'Снимок миграции не найден — восстановление невозможно.' };
    }
    let report: MigrationReport;
    try {
      const result = await rollbackFn(snapshot);
      if (result && typeof result === 'object') {
        const res = result as { ok?: unknown; errors?: unknown };
        report = {
          ok: Boolean(res.ok),
          errors: Array.isArray(res.errors) ? (res.errors as MigrationRollbackError[]) : [],
        };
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
            error: errorText(error).slice(0, 300),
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
