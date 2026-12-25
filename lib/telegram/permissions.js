import { getConfig } from '../runtime-config.js';
import { isAdminId } from '../config.js';
import { getMemberCached } from './member-cache.js';

export async function isGlobalAdmin(/** @type {any} */ userId) {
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

export async function isChatAdmin(/** @type {any} */ chatId, /** @type {any} */ userId) {
  return (await getChatAdminStatus(chatId, userId)) === 'admin';
}

export function isTrusted(/** @type {any} */ settings, /** @type {any} */ userId) {
  return Boolean(settings?.trustedUsers?.includes(String(userId)));
}

/** Нужно ли не трогать пользователя (админ чата, глобальный админ или доверенный). */
export async function isExempt(/** @type {any} */ settings, /** @type {any} */ chatId, /** @type {any} */ userId) {
  if (isTrusted(settings, userId)) return true;
  if (await isGlobalAdmin(userId)) return true;
  if (!settings.exemptAdmins) return false;
  const member = await getMemberCached(chatId, userId);
  // При временной ошибке Telegram не рискуем модерировать возможного администратора.
  return member.status === 'creator' || member.status === 'administrator' || member.status === 'unknown';
}
