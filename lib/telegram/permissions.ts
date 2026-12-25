import type { AsbChatId, AsbSettings } from '@/types/domain.ts';
import { getConfig } from '../runtime-config.ts';
import { isAdminId } from '../config.ts';
import { getMemberCached } from './member-cache.ts';

export async function isGlobalAdmin(userId: number): Promise<boolean> {
  const { adminIds } = await getConfig();
  return isAdminId(adminIds, userId);
}

export async function getChatAdminStatus(chatId: AsbChatId, userId: number): Promise<'admin' | 'not_admin' | 'unknown'> {
  if (await isGlobalAdmin(userId)) return 'admin';
  const member = await getMemberCached(chatId, userId);
  if (member.status === 'creator' || member.status === 'administrator') return 'admin';
  if (member.status === 'unknown') return 'unknown';
  return 'not_admin';
}

export async function isChatAdmin(chatId: AsbChatId, userId: number): Promise<boolean> {
  return (await getChatAdminStatus(chatId, userId)) === 'admin';
}

export function isTrusted(settings: AsbSettings | null | undefined, userId: number): boolean {
  return Boolean(settings?.trustedUsers?.includes(String(userId)));
}

/** Нужно ли не трогать пользователя (админ чата, глобальный админ или доверенный). */
export async function isExempt(settings: AsbSettings, chatId: AsbChatId, userId: number): Promise<boolean> {
  if (isTrusted(settings, userId)) return true;
  if (await isGlobalAdmin(userId)) return true;
  if (!settings.exemptAdmins) return false;
  const member = await getMemberCached(chatId, userId);
  // При временной ошибке Telegram не рискуем модерировать возможного администратора.
  return member.status === 'creator' || member.status === 'administrator' || member.status === 'unknown';
}
