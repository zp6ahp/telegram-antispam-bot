import {
  getJSON,
  setJSON,
  setAdd,
  setMembers,
  setRemove,
  kvDel,
  kvKeys,
  kvRename,
  withLock,
} from './store.js';
import { getSettings, saveSettings } from './settings-store.js';
import { sanitizeStats, pruneDaily, DEFAULT_STATS } from './stats.js';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from './ads/keys.js';

export { getSettings, saveSettings };

const DAY = 86400000;

export async function getChatIds() {
  return setMembers('chats');
}

export async function getChatInfo(chatId) {
  return getJSON(`chat:info:${chatId}`, null);
}

/**
 * Сохраняет/обновляет информацию о чате и добавляет его в общий список.
 * @param {{id:number|string, title?:string, username?:string, type?:string}} chat
 * @param {{active?:boolean}} [opts]
 */
export async function saveChatInfo(chat, opts = {}) {
  const id = String(chat.id);
  return withLock(`lock:chat:info:${id}`, async () => {
    const existing = (await getChatInfo(id)) || null;
    const info = {
      id: Number(chat.id),
      title: chat.title || existing?.title || 'Без названия',
      username: chat.username ?? existing?.username ?? '',
      type: chat.type || existing?.type || 'supergroup',
      active: opts.active !== undefined ? Boolean(opts.active) : (existing?.active ?? true),
      addedAt: existing?.addedAt || Date.now(),
      updatedAt: Date.now(),
    };
    await setJSON(`chat:info:${id}`, info);
    await setAdd('chats', id);
    return info;
  });
}

export async function markChatInactive(chatId) {
  return withLock(`lock:chat:info:${String(chatId)}`, async () => {
    const info = await getChatInfo(chatId);
    if (!info) return null;
    info.active = false;
    info.updatedAt = Date.now();
    await setJSON(`chat:info:${chatId}`, info);
    return info;
  });
}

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

async function updateAdDeletions(transform) {
  await withLock('lock:ads:deletions', async () => {
    const raw = await getJSON(AD_DELETIONS_KEY, []);
    if (!Array.isArray(raw) || !raw.length) return;
    let changed = false;
    const next = [];
    for (const entry of raw) {
      const mapped = transform(entry);
      if (mapped !== entry) changed = true;
      if (mapped) next.push(mapped);
    }
    if (!changed) return;
    if (next.length) await setJSON(AD_DELETIONS_KEY, next);
    else await kvDel(AD_DELETIONS_KEY);
  });
}

export async function removeChat(chatId) {
  const id = String(chatId);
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
  await removeChat(oldId);
  return oldInfo;
}

export async function getStats(chatId) {
  return sanitizeStats((await getJSON(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
}

/**
 * Инкрементирует счётчики статистики чата (включая дневные).
 * Поддерживаемые поля: messages, spam, warns, punishments, captchaPass, captchaFail.
 */
export async function bumpStats(chatId, fields = {}) {
  return withLock(`lock:stats:${String(chatId)}`, async () => {
    const stats = sanitizeStats((await getJSON(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
    const today = new Date().toISOString().slice(0, 10);
    if (!stats.daily[today]) stats.daily[today] = { messages: 0, spam: 0, warns: 0, punishments: 0 };
    const day = stats.daily[today];
    for (const [key, delta] of Object.entries(fields)) {
      const d = Number(delta) || 0;
      if (!d) continue;
      if (key === 'messages' || key === 'spam' || key === 'warns' || key === 'punishments') {
        stats[key] = Math.max(0, stats[key] + d);
        day[key] = Math.max(0, day[key] + d);
      } else if (key in stats) {
        stats[key] = Math.max(0, stats[key] + d);
      }
    }
    stats.daily = pruneDaily(stats.daily, 14);
    await setJSON(`chat:stats:${chatId}`, stats);
    return stats;
  });
}

export async function getLogs(chatId) {
  const logs = await getJSON(`chat:logs:${chatId}`, []);
  return Array.isArray(logs) ? logs : [];
}

export async function addLog(chatId, entry) {
  return withLock(`lock:logs:${String(chatId)}`, async () => {
    const logs = await getLogs(chatId);
    const item = { t: Date.now(), ...entry };
    logs.unshift(item);
    const trimmed = logs.slice(0, 100);
    await setJSON(`chat:logs:${chatId}`, trimmed);
    return item;
  });
}

export async function getWarns(chatId, userId, expireDays = 14) {
  const key = `warns:${chatId}:${userId}`;
  const list = await getJSON(key, []);
  if (!Array.isArray(list)) return [];
  const cutoff = Date.now() - Math.max(1, expireDays) * DAY;
  return list.filter((w) => w && Number(w.at) >= cutoff);
}

export async function saveWarns(chatId, userId, list, expireDays = 14) {
  const key = `warns:${chatId}:${userId}`;
  if (!list || !list.length) {
    await kvDel(key);
    return;
  }
  const ttl = Math.max(1, expireDays) * 86400 + 86400;
  await setJSON(key, list, ttl);
}

export async function clearWarns(chatId, userId) {
  await kvDel(`warns:${chatId}:${userId}`);
}

export { DAY };
