import {
  getJSON,
  setJSON,
  setAdd,
  setMembers,
  kvDel,
  kvKeys,
  kvRename,
  withLock,
} from '../store.js';
import { getSettings, saveSettings } from '../settings-store.js';
import { sanitizeStats } from '../stats.js';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.js';
import { updateAdDeletions } from './ad-deletions.js';
import { getChatInfo, saveChatInfo } from './info.js';
import { removeChat } from './remove.js';
import { CHAT_SCOPED_PREFIXES, migrationMarkerKey } from './chat-keys.js';
import { rollbackMigration } from './migration-rollback.js';

const MAX_MARKER_ERRORS = 20;

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке выполняется откат к снимку (с повторами),
 * а в `chat:migration:<oldId>` сохраняется маркер сбоя и отчёт об откате.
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
    await setJSON(markerKey, { from: oldId, to: newId, startedAt }, 24 * 3600);
    const movedKeys = [];
    let oldData = {};
    let newBefore = {};
    let chatsBefore;
    let adsChatsBefore;
    let captured = false;

    try {
      const [oldInfo, oldSettings, oldStats, oldLogs, oldCaptchas, oldAds, oldAdDeletions] =
        await Promise.all([
          getChatInfo(oldId),
          getSettings(oldId),
          getJSON(`chat:stats:${oldId}`, null),
          getJSON(`chat:logs:${oldId}`, null),
          getJSON(`captchas:${oldId}`, null),
          getJSON(`ads:${oldId}`, null),
          getJSON(AD_DELETIONS_KEY, null),
        ]);
      oldData = {
        info: oldInfo,
        settings: oldSettings,
        stats: oldStats,
        logs: oldLogs,
        captchas: oldCaptchas,
        ads: oldAds,
        adDeletions: oldAdDeletions,
      };
      const newEntries = Object.entries(newKeys);
      const beforeValues = await Promise.all(newEntries.map(([, key]) => getJSON(key, null)));
      newBefore = Object.fromEntries(newEntries.map(([name], i) => [name, beforeValues[i]]));
      chatsBefore = await setMembers('chats');
      adsChatsBefore = await setMembers(ADS_CHATS_KEY);
      captured = true;

      await saveChatInfo(
        {
          id: Number(newChatId),
          title: chat.title || oldInfo?.title || 'Чат',
          type: 'supergroup',
          username: chat.username || oldInfo?.username || '',
        },
        { active: true }
      );
      await saveSettings(newId, oldSettings);
      if (oldStats) await setJSON(`chat:stats:${newId}`, sanitizeStats(oldStats));
      if (Array.isArray(oldLogs) && oldLogs.length) {
        await setJSON(`chat:logs:${newId}`, oldLogs.slice(0, 100));
      }
      if (oldCaptchas && typeof oldCaptchas === 'object') {
        await setJSON(`captchas:${newId}`, oldCaptchas);
      }
      if (Array.isArray(oldAds) && oldAds.length) {
        const movedAds = oldAds.map((ad) => ({ ...ad, chatId: Number(newChatId) }));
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
      return oldInfo;
    } catch (error) {
      let rollbackReport = { ok: true, errors: [] };
      if (captured) {
        const snapshot = {
          oldId,
          newId,
          startedAt,
          old: oldData,
          newKeys,
          newBefore,
          chatsBefore,
          adsChatsBefore,
          movedKeys,
        };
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
          24 * 3600
        );
      } catch {
        /* ignore marker write failure */
      }
      console.error('[chatdata] migration failed:', oldId, '->', newId, error?.message || error);
      throw error;
    }
  });
}
