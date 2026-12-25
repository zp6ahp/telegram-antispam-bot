import { migrateChatData } from '../../chatdata.js';
import { getApi, sendHtml } from '../../telegram.js';
import { getSettings } from '../../settings-store.js';
import { settingsLocale } from '../helpers/locale.js';
import { t } from '../../i18n/index.js';

/** Переносит данные чата при превращении группы в супергруппу. */
export async function handleChatMigration(/** @type {any} */ chat, /** @type {any} */ newChatId) {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    const locale = settingsLocale(await getSettings(newChatId));
    await sendHtml(await getApi(), newChatId, t(locale, 'bot.migration.done'));
  } catch (/** @type {any} */ error) {
    console.warn('[migration]', error?.message || error);
  }
}
