import { migrateChatData } from '../../chatdata.ts';
import { getApi, sendHtml } from '../../telegram.ts';
import { getSettings } from '../../settings-store.ts';
import { settingsLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

/** Переносит данные чата при превращении группы в супергруппу. */
/** @param {AsbTelegramChat} chat @param {any} newChatId @returns {Promise<void>} */
export async function handleChatMigration(chat, newChatId) {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    const locale = settingsLocale(await getSettings(newChatId));
    await sendHtml(await getApi(), newChatId, t(locale, 'bot.migration.done'));
  } catch (/** @type {any} */ error) {
    console.warn('[migration]', error?.message || error);
  }
}
