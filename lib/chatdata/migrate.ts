import { setJSON, kvDel, withLock } from '../store.ts';
import { removeChat } from './remove.ts';
import { migrationMarkerKey, migrationSnapshotKey } from './chat-keys.ts';
import { rollbackMigration } from './migration-rollback.ts';
import { captureMigrationSnapshot } from './migration-snapshot.ts';
import { applyMigrationSteps } from './migration-steps.ts';
import {
  MIGRATION_MARKER_TTL_SEC,
  MAX_MARKER_ERRORS,
  buildMigrationFailureMarker,
  saveMigrationFailureMarker,
} from './migration-marker.ts';
import type { MigrationReport, MigrationRollbackError } from './migration-marker.ts';
import type { AsbChatId, AsbChatInfo } from '@/types/domain.ts';
import type { MigrationMovedKey, MigrationSnapshot } from './migration-snapshot.ts';

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (message) return String(message);
  }
  return String(error);
}

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке выполняется откат к снимку (с повторами),
 * а в `chat:migration:<oldId>` сохраняется маркер сбоя и отчёт об откате.
 * Снимок хранится в `chat:migration-snapshot:<oldId>` для повторного восстановления
 * через recoverIncompleteMigration, если откат не удался с первого раза.
 */
export async function migrateChatData(
  oldChatId: AsbChatId,
  newChatId: AsbChatId,
  chat: { title?: string; username?: string; [key: string]: unknown } = {},
  {
    removeChatFn = removeChat,
    rollbackFn = rollbackMigration,
  }: {
    removeChatFn?: (
      oldId: string,
      options: { releaseCaptchaUsers: boolean; keepMigrationKeys: boolean }
    ) => Promise<unknown>;
    rollbackFn?: (snapshot: MigrationSnapshot) => Promise<unknown>;
  } = {}
): Promise<AsbChatInfo | null> {
  const oldId = String(oldChatId);
  const newId = String(newChatId);
  if (oldId === newId) {
    const error = new Error('ID старого и нового чата совпадают — миграция не требуется.') as Error & {
      code?: string;
    };
    error.code = 'MIGRATION_SAME_CHAT';
    throw error;
  }
  const markerKey = migrationMarkerKey(oldId);
  const snapshotKey = migrationSnapshotKey(oldId);
  const newKeys = {
    info: `chat:info:${newId}`,
    settings: `chat:settings:${newId}`,
    stats: `chat:stats:${newId}`,
    logs: `chat:logs:${newId}`,
    captchas: `captchas:${newId}`,
    ads: `ads:${newId}`,
  };

  return withLock(`lock:migrate:${oldId}`, async () => {
    const startedAt = Date.now();
    await setJSON(markerKey, { from: oldId, to: newId, startedAt }, MIGRATION_MARKER_TTL_SEC);
    const movedKeys: MigrationMovedKey[] = [];
    let snapshot: MigrationSnapshot | null = null;
    let captured = false;

    try {
      snapshot = await captureMigrationSnapshot({ oldId, newId, newKeys });
      snapshot.startedAt = startedAt;
      snapshot.movedKeys = movedKeys;
      captured = true;
      await setJSON(snapshotKey, snapshot, MIGRATION_MARKER_TTL_SEC);
      await applyMigrationSteps({ oldId, newId, chat, snapshot, movedKeys });
      await removeChatFn(oldId, { releaseCaptchaUsers: false, keepMigrationKeys: true });
      await kvDel(markerKey);
      await kvDel(snapshotKey);
      return snapshot.old.info;
    } catch (error) {
      let rollbackReport: MigrationReport = { ok: true, errors: [] };
      if (captured) {
        const snap = snapshot as MigrationSnapshot;
        snap.movedKeys = movedKeys;
        try {
          const result = await rollbackFn(snap);
          if (result && typeof result === 'object') {
            const res = result as { ok?: unknown; errors?: unknown };
            rollbackReport = {
              ok: Boolean(res.ok),
              errors: Array.isArray(res.errors) ? (res.errors as MigrationRollbackError[]) : [],
            };
          } else {
            rollbackReport = {
              ok: false,
              errors: [{ operation: 'rollback', target: `${oldId}->${newId}`, error: 'Пустой отчёт отката' }],
            };
          }
        } catch (rollbackError) {
          rollbackReport = {
            ok: false,
            errors: [
              {
                operation: 'rollback',
                target: `${oldId}->${newId}`,
                error: errorText(rollbackError).slice(0, 300),
              },
            ],
          };
        }
        if (!rollbackReport.ok) {
          console.error(
            '[chatdata] migration rollback incomplete:',
            oldId,
            '->',
            newId,
            JSON.stringify(rollbackReport.errors.slice(0, MAX_MARKER_ERRORS))
          );
          try {
            await setJSON(snapshotKey, snap, MIGRATION_MARKER_TTL_SEC);
          } catch {
            /* ignore snapshot save failure */
          }
        } else {
          try {
            await kvDel(snapshotKey);
          } catch {
            /* ignore snapshot cleanup failure */
          }
        }
      }
      await saveMigrationFailureMarker(
        markerKey,
        buildMigrationFailureMarker({ oldId, newId, startedAt, error, rollbackReport })
      );
      console.error('[chatdata] migration failed:', oldId, '->', newId, errorText(error) || error);
      throw error;
    }
  });
}
