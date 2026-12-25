// @ts-check
import { setJSON } from '../store.js';

export const MIGRATION_MARKER_TTL_SEC = 24 * 3600;
export const MAX_MARKER_ERRORS = 20;

/**
 * Формирует маркер неуспешной миграции с отчётом об откате.
 * @param {{ oldId: any, newId: any, startedAt: any, error: any, rollbackReport: any }} input
 * @returns {any}
 */
export function buildMigrationFailureMarker({
  oldId,
  newId,
  startedAt,
  error,
  rollbackReport,
}) {
  const rollbackErrors = (rollbackReport?.errors || []).slice(0, MAX_MARKER_ERRORS);
  return {
    from: oldId,
    to: newId,
    startedAt,
    failedAt: Date.now(),
    error: String(error?.message || error).slice(0, 300),
    rollbackIncomplete: !rollbackReport?.ok,
    rollback: { ok: Boolean(rollbackReport?.ok), errors: rollbackErrors },
  };
}

/**
 * Сохраняет маркер сбоя, не роняя исходную ошибку миграции.
 * @param {string} markerKey
 * @param {any} marker
 * @returns {Promise<void>}
 */
export async function saveMigrationFailureMarker(markerKey, marker) {
  try {
    await setJSON(markerKey, marker, MIGRATION_MARKER_TTL_SEC);
  } catch {
    /* ignore marker write failure */
  }
}
