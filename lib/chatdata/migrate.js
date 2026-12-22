import {
  getJSON,
  setJSON,
  setAdd,
  setRemove,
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

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 * Шаги идемпотентны; при ошибке возвращаются старые данные и удаляются частично
 * созданные ключи нового чата, а в `chat:migration:<oldId>` остаётся маркер сбоя.
 */
export async function migrateChatData(oldChatId, newChatId, chat = {}, { removeChatFn = removeChat } = {}) {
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
    let oldInfo;
    let oldSettings;
    let oldStats;
    let oldLogs;
    let oldCaptchas;
    let oldAds;
    let oldAdDeletions;
    let newBefore;
    let chatsBefore;
    let adsChatsBefore;

    try {
      const oldData = await Promise.all([
        getChatInfo(oldId),
        getSettings(oldId),
        getJSON(`chat:stats:${oldId}`, null),
        getJSON(`chat:logs:${oldId}`, null),
        getJSON(`captchas:${oldId}`, null),
        getJSON(`ads:${oldId}`, null),
        getJSON(AD_DELETIONS_KEY, null),
      ]);
      [oldInfo, oldSettings, oldStats, oldLogs, oldCaptchas, oldAds, oldAdDeletions] = oldData;
      newBefore = await Promise.all(Object.values(newKeys).map((key) => getJSON(key, null)));
      chatsBefore = await setMembers('chats');
      adsChatsBefore = await setMembers(ADS_CHATS_KEY);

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
      // Компенсация: возвращаем per-user ключи и старые данные чата.
      for (const { from, to } of [...movedKeys].reverse()) {
        try {
          await kvRename(to, from);
        } catch {
          /* ignore rollback failure */
        }
      }
      try {
        const newKeyList = Object.values(newKeys);
        for (let i = 0; i < newKeyList.length; i++) {
          const before = newBefore?.[i];
          if (before === null || before === undefined) await kvDel(newKeyList[i]);
          else await setJSON(newKeyList[i], before);
        }
        if (chatsBefore) {
          if (chatsBefore.includes(oldId)) await setAdd('chats', oldId);
          else await setRemove('chats', oldId);
          if (chatsBefore.includes(newId)) await setAdd('chats', newId);
          else await setRemove('chats', newId);
        }
        if (adsChatsBefore) {
          if (adsChatsBefore.includes(oldId)) await setAdd(ADS_CHATS_KEY, oldId);
          else await setRemove(ADS_CHATS_KEY, oldId);
          if (adsChatsBefore.includes(newId)) await setAdd(ADS_CHATS_KEY, newId);
          else await setRemove(ADS_CHATS_KEY, newId);
        }
        if (oldInfo) await setJSON(`chat:info:${oldId}`, oldInfo);
        if (oldSettings) await setJSON(`chat:settings:${oldId}`, oldSettings);
        if (oldStats) await setJSON(`chat:stats:${oldId}`, oldStats);
        if (Array.isArray(oldLogs) && oldLogs.length) await setJSON(`chat:logs:${oldId}`, oldLogs);
        if (oldCaptchas && typeof oldCaptchas === 'object') {
          await setJSON(`captchas:${oldId}`, oldCaptchas);
        }
        if (Array.isArray(oldAds) && oldAds.length) await setJSON(`ads:${oldId}`, oldAds);
        if (Array.isArray(oldAdDeletions)) await setJSON(AD_DELETIONS_KEY, oldAdDeletions);
      } catch {
        /* ignore snapshot restore failure */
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
