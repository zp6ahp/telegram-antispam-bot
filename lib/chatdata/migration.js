import { getJSON, setJSON, setAdd, setRemove, kvDel, kvKeys, kvRename, withLock } from '../store.js';
import { getSettings, saveSettings } from '../settings-store.js';
import { sanitizeStats } from '../stats.js';
import { ADS_CHATS_KEY } from '../ads/keys.js';
import { updateAdDeletions } from './ad-deletions.js';
import { getChatInfo, saveChatInfo } from './info.js';
import { releasePendingCaptchaUsers } from '../captcha/cleanup.js';

const migrationMarkerKey = (oldId) => `chat:migration:${oldId}`;

// Префиксы ключей с форматом `<prefix>:<chatId>:<userId>` — их нужно чистить
// при удалении чата и переносить при смене ID (группа → супергруппа).
const CHAT_SCOPED_PREFIXES = ['warns', 'trust', 'flood', 'dup', 'member', 'reportcd', 'join'];

async function listChatScopedKeys(chatId) {
  const id = String(chatId);
  const keys = [];
  for (const prefix of CHAT_SCOPED_PREFIXES) {
    const found = await kvKeys(`${prefix}:${id}:*`);
    keys.push(...found);
  }
  return keys;
}

export async function removeChat(chatId, { releaseCaptchaUsers = true, api = null } = {}) {
  const id = String(chatId);
  if (releaseCaptchaUsers) {
    try {
      await releasePendingCaptchaUsers(id, { api });
    } catch (error) {
      console.warn('[chatdata] release captcha users failed:', id, error?.message || error);
    }
  }
  const keys = [
    `chat:info:${id}`,
    `chat:settings:${id}`,
    `chat:stats:${id}`,
    `chat:logs:${id}`,
    `captchas:${id}`,
    `ads:${id}`,
    ...(await listChatScopedKeys(id)),
  ];
  // Чистим ключи пачками, чтобы не упереться в лимит аргументов команды DEL.
  for (let i = 0; i < keys.length; i += 100) {
    await kvDel(...keys.slice(i, i + 100));
  }
  await setRemove('chats', id);
  await setRemove(ADS_CHATS_KEY, id);
  await updateAdDeletions((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    return String(entry.chatId) === id ? null : entry;
  });
}

/**
 * Переносит данные чата при превращении обычной группы в супергруппу
 * (ID чата меняется) и удаляет старую запись, чтобы в панели не оставалось дубля.
 */
export async function migrateChatData(oldChatId, newChatId, chat = {}) {
  const oldId = String(oldChatId);
  const newId = String(newChatId);
  const markerKey = migrationMarkerKey(oldId);
  return withLock(`lock:migrate:${oldId}`, async () => {
  const startedAt = Date.now();
  await setJSON(markerKey, { from: oldId, to: newId, startedAt }, 24 * 3600);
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
    if (Array.isArray(oldLogs) && oldLogs.length) await setJSON(`chat:logs:${newId}`, oldLogs.slice(0, 100));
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
        if (suffix) await kvRename(key, `${prefixNew}${suffix}`);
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
    try {
      await setJSON(
        markerKey,
        { from: oldId, to: newId, startedAt, failedAt: Date.now(), error: String(error?.message || error).slice(0, 300) },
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
