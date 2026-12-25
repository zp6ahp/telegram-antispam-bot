import type { AsbBotRegistrar } from '@/types/domain.ts';
import { saveChatInfo, markChatInactive } from '../../chatdata.ts';
import { sendHtml } from '../../telegram.ts';
import { escapeHtml } from '../../format.ts';
import { getSettings } from '../../settings-store.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { t, DEFAULT_LOCALE} from '../../i18n/index.ts';
import { errorMessage } from '../../errors.ts';
import { logger } from '../../logger.ts';
export function registerChatLifecycleEvents(bot: AsbBotRegistrar): void {
  bot.on('my_chat_member', async (ctx) => {
    const upd = ctx.myChatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldStatus = upd.old_chat_member?.status;
    const newStatus = upd.new_chat_member?.status;

    if (newStatus === 'left' || newStatus === 'kicked') {
      try {
        await markChatInactive(chat.id);
      } catch (error) {
        logger.warn('[my_chat_member] mark inactive failed:', errorMessage(error));
      }
      return;
    }
    if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'restricted') {
      try {
        await saveChatInfo(chat, { active: true });
      } catch (error) {
        logger.warn('[my_chat_member] save chat info failed:', errorMessage(error));
      }
      const wasAbsent = oldStatus === 'left' || oldStatus === 'kicked';
      if (wasAbsent) {
        let locale = (DEFAULT_LOCALE as string);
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
        let locale = (DEFAULT_LOCALE as string);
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
