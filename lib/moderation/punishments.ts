import type { AsbChatId, AsbPunishResult, AsbTelegramApi } from '@/types/domain.ts';
import { tg } from '../telegram.ts';
import { logger } from '../logger.ts';

export const MUTE_PERMISSIONS = {
  can_send_messages: false,
  can_send_audios: false,
  can_send_documents: false,
  can_send_photos: false,
  can_send_videos: false,
  can_send_video_notes: false,
  can_send_voice_notes: false,
  can_send_polls: false,
  can_send_other_messages: false,
  can_add_web_page_previews: false,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
  can_manage_topics: false,
};

export const UNMUTE_PERMISSIONS = {
  can_send_messages: true,
  can_send_audios: true,
  can_send_documents: true,
  can_send_photos: true,
  can_send_videos: true,
  can_send_video_notes: true,
  can_send_voice_notes: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
  can_manage_topics: false,
};

export async function muteMember(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  userId: number,
  minutes: number
): Promise<AsbPunishResult> {
  const safeMinutes = Math.max(1, Number(minutes) || 60);
  const untilDate = Math.floor((Date.now() + safeMinutes * 60000) / 1000);
  const res = await tg(() => api.restrictChatMember(chatId, userId, MUTE_PERMISSIONS, {
      until_date: untilDate,
      use_independent_chat_permissions: true,
    })
  );
  if (!res.ok) logger.warn('[mute]', chatId, userId, res.error);
  return res;
}

/** Снимает ограничения, возвращая права по умолчанию для чата. */
export async function restorePermissions(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  userId: number
): Promise<AsbPunishResult> {
  let permissions: Record<string, unknown> = UNMUTE_PERMISSIONS;
  try {
    const chat = await api.getChat(chatId);
    if (chat?.permissions && typeof chat.permissions === 'object') {
      permissions = chat.permissions;
    }
  } catch {
    /* используем права по умолчанию */
  }
  const res = await tg(() => api.restrictChatMember(chatId, userId, permissions, {
      use_independent_chat_permissions: true,
    })
  );
  if (!res.ok) logger.warn('[unmute]', chatId, userId, res.error);
  return res;
}

/** Выполняет наказание: mute | kick | ban. */
export async function executePunishment(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  userId: number,
  action: string,
  minutes = 60
): Promise<AsbPunishResult> {
  if (action === 'mute') {
    return muteMember(api, chatId, userId, minutes);
  }
  if (action === 'kick') {
    const ban = await tg(() => api.banChatMember(chatId, userId));
    if (!ban.ok) {
      logger.warn('[kick] ban failed:', ban.error);
      return ban;
    }
    await tg(() => api.unbanChatMember(chatId, userId, { only_if_banned: true }));
    return { ok: true };
  }
  if (action === 'ban') {
    const res = await tg(() => api.banChatMember(chatId, userId));
    if (!res.ok) logger.warn('[ban]', res.error);
    return res;
  }
  return { ok: true };
}
