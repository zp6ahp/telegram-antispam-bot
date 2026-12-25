import { migrateChatData } from '../../chatdata.ts';
import { getApi, sendHtml } from '../../telegram.ts';
import { getSettings } from '../../settings-store.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { t } from '../../i18n/index.ts';

/** Переносит данные чата при превращении группы в супергруппу. */
/** @param {AsbTelegramChat} chat @param {any} newChatId @returns {Promise<void>} */
export async function handleChatMigration(chat: AsbTelegramChat, newChatId: any): Promise<void> {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    const locale = settingsLocale(await getSettings(newChatId));
    await sendHtml(await getApi(), newChatId, t(locale, 'bot.migration.done'));
  } catch (error: any) {
    console.warn('[migration]', error?.message || error);
  }
}
