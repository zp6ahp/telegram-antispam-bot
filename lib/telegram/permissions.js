import { getConfig } from '../runtime-config.js';
import { isAdminId } from '../config.js';
import { getMemberCached } from './member-cache.js';

export async function isGlobalAdmin(userId) {
  const { adminIds } = await getConfig();
  return isAdminId(adminIds, userId);
}

export async function isChatAdmin(chatId, userId) {
  if (await isGlobalAdmin(userId)) return true;
  const member = await getMemberCached(chatId, userId);
  return member.status === 'creator' || member.status === 'administrator';
}

export function isTrusted(settings, userId) {
  return Boolean(settings?.trustedUsers?.includes(String(userId)));
}

/** Нужно ли не трогать пользователя (админ чата, глобальный админ или доверенный). */
export async function isExempt(settings, chatId, userId) {
  if (isTrusted(settings, userId)) return true;
  if (await isGlobalAdmin(userId)) return true;
  if (!settings.exemptAdmins) return false;
  const member = await getMemberCached(chatId, userId);
  // При временной ошибке Telegram не рискуем модерировать возможного администратора.
  return member.status === 'creator' || member.status === 'administrator' || member.status === 'unknown';
}
