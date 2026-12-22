import { getJSON, setJSON, setAdd, kvDel, kvKeys, kvRename, withLock } from '../store.js';
import { getSettings, saveSettings } from '../settings-store.js';
import { sanitizeStats } from '../stats.js';
import { ADS_CHATS_KEY } from '../ads/keys.js';
import { updateAdDeletions } from './ad-deletions.js';
import { getChatInfo, saveChatInfo } from './info.js';
import { removeChat } from './remove.js';
import { CHAT_SCOPED_PREFIXES, migrationMarkerKey } from './chat-keys.js';

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке per-user ключи возвращаются обратно, а в
 * `chat:migration:<oldId>` остаётся маркер с описанием сбоя для диагностики/повтора.
 */
export async function migrateChatData(oldChatId, newChatId, chat = {}) {
  const oldId = String(oldChatId);
  const newId = String(newChatId);
  const markerKey = migrationMarkerKey(oldId);

  return withLock(`lock:migrate:${oldId}`, async () => {
    const startedAt = Date.now();
    await setJSON(markerKey, { from: oldId, to: newId, startedAt }, 24 * 3600);
    const movedKeys = [];

    try {
      const [oldInfo, oldSettings, oldStats, oldLogs, oldCaptchas, oldAds] = await Promise.all([
        getChatInfo(oldId),
        getSettings(oldId),
        getJSON(`chat:stats:${oldId}`, null),
        getJSON(`chat:logs:${oldId}`, null),
        getJSON(`captchas:${oldId}`, null),
        getJSON(`ads:${oldId}`, null),
      ]);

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
      await removeChat(oldId, { releaseCaptchaUsers: false });
      await kvDel(markerKey);
      return oldInfo;
    } catch (error) {
      // Компенсация: возвращаем перенесённые per-user ключи в старый чат.
      for (const { from, to } of movedKeys.reverse()) {
        try {
          await kvRename(to, from);
        } catch {
          /* ignore rollback failure */
        }
      }
      try {
        await setJSON(
          markerKey,
          {
            from: oldId,
            to: newId,
            startedAt,
            failedAt: Date.now(),
            error: String(error?.message || error).slice(0, 300),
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
