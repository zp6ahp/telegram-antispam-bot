import type { AsbChatId } from '@/types/domain.ts';
import { setJSON } from '../store.ts';

export const MIGRATION_MARKER_TTL_SEC = 24 * 3600;
export const MAX_MARKER_ERRORS = 20;

export interface MigrationRollbackError {
  operation: string;
  target: string;
  error: string;
  attempts?: number;
  [key: string]: unknown;
}

export interface MigrationReport {
  ok: boolean;
  errors: MigrationRollbackError[];
}

export interface MigrationFailureMarkerInput {
  oldId: AsbChatId;
  newId: AsbChatId;
  startedAt: number;
  error: unknown;
  rollbackReport: MigrationReport | null | undefined;
}

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (message) return String(message);
  }
  return String(error);
}

/** Формирует маркер неуспешной миграции с отчётом об откате. */
export function buildMigrationFailureMarker({
  oldId,
  newId,
  startedAt,
  error,
  rollbackReport,
}: MigrationFailureMarkerInput) {
  const rollbackErrors = (rollbackReport?.errors || []).slice(0, MAX_MARKER_ERRORS);
  return {
    from: oldId,
    to: newId,
    startedAt,
    failedAt: Date.now(),
    error: errorText(error).slice(0, 300),
    rollbackIncomplete: !rollbackReport?.ok,
    rollback: { ok: Boolean(rollbackReport?.ok), errors: rollbackErrors },
  };
}

/** Сохраняет маркер сбоя, не роняя исходную ошибку миграции. */
export async function saveMigrationFailureMarker(
  markerKey: string,
  marker: Record<string, unknown>
): Promise<void> {
  try {
    await setJSON(markerKey, marker, MIGRATION_MARKER_TTL_SEC);
  } catch {
    /* ignore marker write failure */
  }
}
