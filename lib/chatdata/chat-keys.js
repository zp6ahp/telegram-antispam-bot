// @ts-check
import { kvKeys } from '../store.js';

// Префиксы ключей с форматом `<prefix>:<chatId>:<userId>` — их нужно чистить
// при удалении чата и переносить при смене ID (группа → супергруппа).
export const CHAT_SCOPED_PREFIXES = ['warns', 'trust', 'flood', 'dup', 'member', 'reportcd', 'join'];

/** @param {any} oldId @returns {string} */
export const migrationMarkerKey = (oldId) => `chat:migration:${oldId}`;
/** @param {any} oldId @returns {string} */
export const migrationSnapshotKey = (oldId) => `chat:migration-snapshot:${oldId}`;

/** @param {any} chatId @returns {Promise<string[]>} */
export async function listChatScopedKeys(chatId) {
  const id = String(chatId);
  /** @type {string[]} */
  const keys = [];
  for (const prefix of CHAT_SCOPED_PREFIXES) {
    const found = await kvKeys(`${prefix}:${id}:*`);
    keys.push(...found);
  }
  return keys;
}
