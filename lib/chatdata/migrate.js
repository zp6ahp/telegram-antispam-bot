// @ts-check
import { setJSON, kvDel, withLock } from '../store.js';
import { removeChat } from './remove.js';
import { migrationMarkerKey, migrationSnapshotKey } from './chat-keys.js';
import { rollbackMigration } from './migration-rollback.js';
import { captureMigrationSnapshot } from './migration-snapshot.js';
import { applyMigrationSteps } from './migration-steps.js';
import {
  MIGRATION_MARKER_TTL_SEC,
  MAX_MARKER_ERRORS,
  buildMigrationFailureMarker,
  saveMigrationFailureMarker,
} from './migration-marker.js';

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке выполняется откат к снимку (с повторами),
 * а в `chat:migration:<oldId>` сохраняется маркер сбоя и отчёт об откате.
 * Снимок хранится в `chat:migration-snapshot:<oldId>` для повторного восстановления
 * через recoverIncompleteMigration, если откат не удался с первого раза.
 * @param {any} oldChatId
 * @param {any} newChatId
 * @param {any} [chat]
 * @param {{ removeChatFn?: any, rollbackFn?: any }} [options]
 * @returns {Promise<any>}
 */
export async function migrateChatData(
  oldChatId,
  newChatId,
  chat = {},
  { removeChatFn = removeChat, rollbackFn = rollbackMigration } = {}
) {
  const oldId = String(oldChatId);
  const newId = String(newChatId);
  if (oldId === newId) {
    const error = /** @type {Error & { code?: string }} */ (new Error('ID старого и нового чата совпадают — миграция не требуется.'));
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
    /** @type {any[]} */
    const movedKeys = [];
    /** @type {any} */
    let snapshot = null;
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
      /** @type {{ ok: boolean, errors: any[] }} */
      let rollbackReport = { ok: true, errors: [] };
      if (captured) {
        snapshot.movedKeys = movedKeys;
        try {
          const result = await rollbackFn(snapshot);
          if (result && typeof result === 'object') {
            rollbackReport = {
              ok: Boolean(result.ok),
              errors: Array.isArray(result.errors) ? result.errors : [],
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
                error: String(/** @type {any} */ (rollbackError)?.message || rollbackError).slice(0, 300),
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
            await setJSON(snapshotKey, snapshot, MIGRATION_MARKER_TTL_SEC);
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
      const e = /** @type {any} */ (error);
      console.error('[chatdata] migration failed:', oldId, '->', newId, e?.message || error);
      throw error;
    }
  });
}
