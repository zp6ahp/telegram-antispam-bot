import type { AsbBotContext, AsbTelegramChat, AsbTelegramMessage } from '@/types/domain.ts';
import { handleNewMember } from '../join.ts';
import { handleChatMigration } from './migration.ts';
import { errorMessage } from '../../errors.ts';

/** Обрабатывает сервисные сообщения (вход, миграция, служебные события). */
/**
 * @param {{ ctx: AsbBotContext, chat: AsbTelegramChat, msg: AsbTelegramMessage }} input
 * @returns {Promise<boolean>}
 */
export async function handleServiceMessage({
  ctx,
  chat,
  msg,
}: {
  ctx: AsbBotContext;
  chat: AsbTelegramChat;
  msg: AsbTelegramMessage;
}): Promise<boolean> {
  if (Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
    for (const user of msg.new_chat_members) {
      try {
        await handleNewMember({ api: ctx.api, chat, user, replyTo: msg.message_id });
      } catch (error) {
        console.warn('[new member]', errorMessage(error));
      }
    }
    return true;
  }

  // Апгрейд обычной группы до супергруппы — переносим настройки на новый ID
  if (msg.migrate_to_chat_id) {
    await handleChatMigration(chat, msg.migrate_to_chat_id);
    return true;
  }

  if (
    msg.left_chat_member ||
    msg.new_chat_title ||
    msg.new_chat_photo ||
    msg.delete_chat_photo ||
    msg.group_chat_created ||
    msg.supergroup_chat_created ||
    msg.channel_chat_created ||
    msg.migrate_from_chat_id ||
    msg.pinned_message ||
    msg.is_automatic_forward
  ) {
    return true;
  }
  return false;
}
