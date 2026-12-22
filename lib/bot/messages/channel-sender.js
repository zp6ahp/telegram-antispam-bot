import { tg } from '../../telegram.js';
import { bumpStats } from '../../chatdata.js';
import { logEvent } from '../../moderation.js';
import { truncate } from '../../format.js';

/**
 * Обрабатывает сообщение от имени канала (sender_chat).
 * Возвращает true, если сообщение обработано/проигнорировано этим путём.
 */
export async function handleChannelSender({ api, chat, chatId, settings, msg }) {
  const sender = msg.sender_chat;
  if (!sender) return false;
  if (Number(sender.id) === Number(chatId)) return true; // анонимный админ
  if (settings.forwards?.blockChannelSenders === false) return true;

  await tg(() => api.deleteMessage(chatId, msg.message_id));
  const ban = await tg(() => api.banChatSenderChat(chatId, sender.id));
  await bumpStats(chatId, { spam: 1, ...(ban.ok ? { punishments: 1 } : {}) });
  await logEvent({
    api,
    chatId,
    chatTitle: chat.title || '',
    settings,
    entry: {
      type: 'ban',
      userId: sender.id,
      userName: sender.title || sender.username || 'Канал',
      reason: `Сообщение от имени канала${sender.title ? ` «${truncate(sender.title, 60)}»` : ''}`,
      filter: 'channelSenders',
      by: 'Автомодерация',
      ...(ban.ok ? {} : { error: ban.error }),
    },
  });
  return true;
}
