import { tg } from '../../telegram.ts';
import { bumpStats } from '../../chatdata.ts';
import { logEvent } from '../../moderation.ts';
import { truncate } from '../../format.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

/**
 * Обрабатывает сообщение от имени канала (sender_chat).
 * Возвращает true, если сообщение обработано/проигнорировано этим путём.
 */
/**
 * @param {{ api: AsbTelegramApi, chat: AsbTelegramChat, chatId: any, settings: AsbSettings, msg: AsbTelegramMessage }} input
 * @returns {Promise<boolean>}
 */
export async function handleChannelSender({
  api,
  chat,
  chatId,
  settings,
  msg,
}: {
  api: AsbTelegramApi;
  chat: AsbTelegramChat;
  chatId: any;
  settings: AsbSettings;
  msg: AsbTelegramMessage;
}): Promise<boolean> {
  const sender = msg.sender_chat;
  if (!sender) return false;
  if (Number(sender.id) === Number(chatId)) return true; // анонимный админ
  if (settings.forwards?.blockChannelSenders === false) return true;

  const locale = settingsLocale(settings);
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
      userName: sender.title || sender.username || t(locale, 'common.placeholderChannel'),
      reason: sender.title
        ? t(locale, 'bot.channel.reasonWithTitle', { title: truncate(sender.title, 60) })
        : t(locale, 'bot.channel.reason'),
      filter: 'channelSenders',
      by: t(locale, 'mod.by.auto'),
      ...(ban.ok ? {} : { error: ban.error }),
    },
  });
  return true;
}
