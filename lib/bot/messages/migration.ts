import type { AsbChatId, AsbTelegramChat } from '@/types/domain.ts';
import { migrateChatData } from '../../chatdata.ts';
import { getApi, sendHtml } from '../../telegram.ts';
import { getSettings } from '../../settings-store.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';
import { errorMessage } from '../../errors.ts';
import { logger } from '../../logger.ts';
import { scheduleBotMessageCleanup } from '../../bot-cleanup.ts';

/** Переносит данные чата при превращении группы в супергруппу. */
export async function handleChatMigration(chat: AsbTelegramChat, newChatId: AsbChatId): Promise<void> {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    const settings = await getSettings(newChatId);
    const locale = settingsLocale(settings);
    const sent = await sendHtml(await getApi(), newChatId, t(locale, 'bot.migration.done'));
    if (sent?.message_id) {
      await scheduleBotMessageCleanup({ chatId: newChatId, messageId: sent.message_id, settings, source: 'general' });
    }
  } catch (error) {
    logger.warn('[migration]', errorMessage(error));
  }
}
