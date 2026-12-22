import {
  setJSON,
  setAdd,
  kvDel,
  kvKeys,
  kvRename,
  withLock,
} from '../store.js';
import { saveSettings } from '../settings-store.js';
import { sanitizeStats } from '../stats.js';
import { ADS_CHATS_KEY } from '../ads/keys.js';
import { updateAdDeletions } from './ad-deletions.js';
import { saveChatInfo } from './info.js';
import { removeChat } from './remove.js';
import { CHAT_SCOPED_PREFIXES, migrationMarkerKey, migrationSnapshotKey } from './chat-keys.js';
import { rollbackMigration } from './migration-rollback.js';
import { captureMigrationSnapshot } from './migration-snapshot.js';

const MARKER_TTL_SEC = 24 * 3600;
const MAX_MARKER_ERRORS = 20;

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке выполняется откат к снимку (с повторами),
 * а в `chat:migration:<oldId>` сохраняется маркер сбоя и отчёт об откате.
 * Снимок хранится в `chat:migration-snapshot:<oldId>` для повторного восстановления
 * через recoverIncompleteMigration, если откат не удался с первого раза.
 */
export async function migrateChatData(
  oldChatId,
  newChatId,
  chat = {},
  { removeChatFn = removeChat, rollbackFn = rollbackMigration } = {}
) {
  const oldId = String(oldChatId);
  const newId = String(newChatId);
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
    await setJSON(markerKey, { from: oldId, to: newId, startedAt }, MARKER_TTL_SEC);
    const movedKeys = [];
    let snapshot = null;
    let captured = false;

    try {
      snapshot = await captureMigrationSnapshot({ oldId, newId, newKeys });
      snapshot.startedAt = startedAt;
      snapshot.movedKeys = movedKeys;
      captured = true;
      await setJSON(snapshotKey, snapshot, MARKER_TTL_SEC);
      const { old } = snapshot;

      await saveChatInfo(
        {
          id: Number(newChatId),
          title: chat.title || old.info?.title || 'Чат',
          type: 'supergroup',
          username: chat.username || old.info?.username || '',
        },
        { active: true }
      );
      await saveSettings(newId, old.settings);
      if (old.stats) await setJSON(`chat:stats:${newId}`, sanitizeStats(old.stats));
      if (Array.isArray(old.logs) && old.logs.length) {
        await setJSON(`chat:logs:${newId}`, old.logs.slice(0, 100));
      }
      if (old.captchas && typeof old.captchas === 'object') {
        await setJSON(`captchas:${newId}`, old.captchas);
      }
      if (Array.isArray(old.ads) && old.ads.length) {
        const movedAds = old.ads.map((ad) => ({ ...ad, chatId: Number(newChatId) }));
        await setJSON(`ads:${newId}`, movedAds);
        await setAdd(ADS_CHATS_KEY, newId);
      }
      for (const prefix of CHAT_SCOPED_PREFIXES) {
        const prefixOld = `${prefix}:${oldId}:`;
        const prefixNew = `${prefix}:${newId}:`;
        const keys = await kvKeys(`${prefixOld}*`);
        for (const key of keys) {
          const suffix = key.slice(prefixOld.length);
          if (!suffix) continue;
          const target = `${prefixNew}${suffix}`;
          if (await kvRename(key, target)) movedKeys.push({ from: key, to: target });
        }
      }
      await updateAdDeletions((entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        if (String(entry.chatId) !== oldId) return entry;
        return { ...entry, chatId: Number(newChatId) };
      });
      await removeChatFn(oldId, { releaseCaptchaUsers: false });
      await kvDel(markerKey);
      await kvDel(snapshotKey);
      return old.info;
    } catch (error) {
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
                error: String(rollbackError?.message || rollbackError).slice(0, 300),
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
            await setJSON(snapshotKey, snapshot, MARKER_TTL_SEC);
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
      const rollbackErrors = rollbackReport.errors.slice(0, MAX_MARKER_ERRORS);
      try {
        await setJSON(
          markerKey,
          {
            from: oldId,
            to: newId,
            startedAt,
            failedAt: Date.now(),
            error: String(error?.message || error).slice(0, 300),
            rollbackIncomplete: !rollbackReport.ok,
            rollback: { ok: rollbackReport.ok, errors: rollbackErrors },
          },
          MARKER_TTL_SEC
        );
      } catch {
        /* ignore marker write failure */
      }
      console.error('[chatdata] migration failed:', oldId, '->', newId, error?.message || error);
      throw error;
    }
  });
}
