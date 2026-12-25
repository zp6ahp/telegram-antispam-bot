import { getConfig } from '../runtime-config.ts';
import { isAdminId } from '../config.js';
import { getMemberCached } from './member-cache.js';

/** @param {any} userId @returns {Promise<boolean>} */
export async function isGlobalAdmin(userId) {
  const { adminIds } = await getConfig();
  return isAdminId(adminIds, userId);
}

/** @returns {Promise<'admin'|'not_admin'|'unknown'>} */
export async function getChatAdminStatus(/** @type {any} */ chatId, /** @type {any} */ userId) {
  if (await isGlobalAdmin(userId)) return 'admin';
  const member = await getMemberCached(chatId, userId);
  if (member.status === 'creator' || member.status === 'administrator') return 'admin';
  if (member.status === 'unknown') return 'unknown';
  return 'not_admin';
}

/** @param {any} chatId @param {any} userId @returns {Promise<boolean>} */
export async function isChatAdmin(chatId, userId) {
  return (await getChatAdminStatus(chatId, userId)) === 'admin';
}

/** @param {AsbSettings | null | undefined} settings @param {any} userId @returns {boolean} */
export function isTrusted(settings, userId) {
  return Boolean(settings?.trustedUsers?.includes(String(userId)));
}

/** Нужно ли не трогать пользователя (админ чата, глобальный админ или доверенный). */
/** @param {AsbSettings} settings @param {any} chatId @param {any} userId @returns {Promise<boolean>} */
export async function isExempt(settings, chatId, userId) {
  if (isTrusted(settings, userId)) return true;
  if (await isGlobalAdmin(userId)) return true;
  if (!settings.exemptAdmins) return false;
  const member = await getMemberCached(chatId, userId);
  // При временной ошибке Telegram не рискуем модерировать возможного администратора.
  return member.status === 'creator' || member.status === 'administrator' || member.status === 'unknown';
}
