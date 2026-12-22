import { migrateChatData } from '../../chatdata.js';
import { getApi, sendHtml } from '../../telegram.js';

/** Переносит данные чата при превращении группы в супергруппу. */
export async function handleChatMigration(chat, newChatId) {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    await sendHtml(
      await getApi(),
      newChatId,
      '✅ Чат стал супергруппой — настройки, статистика и журнал антиспама перенесены автоматически.'
    );
  } catch (error) {
    console.warn('[migration]', error?.message || error);
  }
}
