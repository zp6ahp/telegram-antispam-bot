import { saveChatInfo, markChatInactive } from '../../chatdata.js';
import { sendHtml } from '../../telegram.js';
import { escapeHtml } from '../../format.js';
import { getSettings } from '../../settings-store.js';
import { settingsLocale } from '../helpers/locale.js';
import { t, DEFAULT_LOCALE} from '../../i18n/index.js';

export function registerChatLifecycleEvents(/** @type {any} */ bot) {
  bot.on('my_chat_member', async (/** @type {any} */ ctx) => {
    const upd = ctx.myChatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldStatus = upd.old_chat_member?.status;
    const newStatus = upd.new_chat_member?.status;

    if (newStatus === 'left' || newStatus === 'kicked') {
      try {
        await markChatInactive(chat.id);
      } catch (/** @type {any} */ error) {
        console.warn('[my_chat_member] mark inactive failed:', error?.message || error);
      }
      return;
    }
    if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'restricted') {
      try {
        await saveChatInfo(chat, { active: true });
      } catch (/** @type {any} */ error) {
        console.warn('[my_chat_member] save chat info failed:', error?.message || error);
      }
      const wasAbsent = oldStatus === 'left' || oldStatus === 'kicked';
      if (wasAbsent) {
        let locale = DEFAULT_LOCALE;
        try {
          locale = settingsLocale(await getSettings(chat.id));
        } catch {
          locale = DEFAULT_LOCALE;
        }
        const text = t(locale, 'bot.lifecycle.welcome', {
          chat: escapeHtml((chat.title || '').slice(0, 100)),
        });
        await sendHtml(ctx.api, chat.id, text);
      } else if (newStatus === 'administrator' && oldStatus === 'member') {
        let locale = DEFAULT_LOCALE;
        try {
          locale = settingsLocale(await getSettings(chat.id));
        } catch {
          locale = DEFAULT_LOCALE;
        }
        await sendHtml(ctx.api, chat.id, t(locale, 'bot.lifecycle.adminGranted'));
      }
    }
  });
}
