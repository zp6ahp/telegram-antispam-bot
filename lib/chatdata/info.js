// @ts-check
import { getJSON, setJSON, setAdd, setMembers, withLock } from '../store.js';

/** @returns {Promise<string[]>} */
export async function getChatIds() {
  return setMembers('chats');
}

/** @param {any} chatId @returns {Promise<AsbChatInfo | null>} */
export async function getChatInfo(chatId) {
  return getJSON(`chat:info:${chatId}`, null);
}

/**
 * Сохраняет/обновляет информацию о чате и добавляет его в общий список.
 * @param {{id:number|string, title?:string, username?:string, type?:string}} chat
 * @param {{active?:boolean}} [opts]
 * @returns {Promise<AsbChatInfo>}
 */
export async function saveChatInfo(chat, opts = {}) {
  const id = String(chat.id);
  return withLock(`lock:chat:info:${id}`, async () => {
    const existing = (await getChatInfo(id)) || null;
    /** @type {AsbChatInfo} */
    const info = {
      id: Number(chat.id),
      title: chat.title || existing?.title || 'Untitled',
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

/** @param {any} chatId @returns {Promise<AsbChatInfo | null>} */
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
