import { kvSetNX } from '../store.ts';
import { getSettings } from '../settings-store.ts';
import { saveChatInfo, bumpStats } from '../chatdata.ts';
import { tg } from '../telegram.ts';
import { executePunishment, logEvent } from '../moderation.ts';
import { sendWelcome, createCaptcha } from '../captcha.ts';
import { checkSpamDb } from '../spamdb.ts';
import { startTrustForNewMember } from '../sandbox.ts';
import { fullName } from '../format.ts';
import { settingsLocale } from './helpers/locale.ts';
import { t } from '../i18n/index.ts';

/**
 * @param {{ api: AsbTelegramApi, chat: AsbTelegramChat | null | undefined, user: AsbTelegramUser | null | undefined, replyTo?: any }} input
 * @returns {Promise<void>}
 */
export async function handleNewMember({
  api,
  chat,
  user,
  replyTo,
}: {
  api: AsbTelegramApi;
  chat: AsbTelegramChat | null | undefined;
  user: AsbTelegramUser | null | undefined;
  replyTo?: any;
}): Promise<void> {
  if (!chat || chat.type === 'private' || !user || user.is_bot) return;
  const chatId = chat.id;
  const settings = await getSettings(chatId);
  const locale = settingsLocale(settings);
  try {
    await saveChatInfo(chat, { active: true });
  } catch (error: any) {
    console.warn('[join] save chat info failed:', error?.message || error);
  }
  // Если модерация чата выключена — не приветствуем, не выдаём капчу и не проверяем базы.
  if (!settings.enabled) return;
  if (
    !settings.welcome.enabled &&
    !settings.captcha.enabled &&
    !settings.sandbox?.enabled &&
    !settings.spamDb?.enabled
  ) {
    return;
  }

  // Защита от дублирования: Telegram может прислать и chat_member, и new_chat_members
  const first = await kvSetNX(`join:${chatId}:${user.id}`, '1', 30);
  if (!first) return;

  // Проверка по внешним базам спамеров (CAS / LOLS) до капчи и приветствия
  if (settings.spamDb?.enabled && settings.spamDb.onJoin) {
    try {
      const hit = await checkSpamDb(user.id, settings);
      if (hit.hit) {
        const action = settings.spamDb.action === 'kick' ? 'kick' : 'ban';
        const res = await executePunishment(api, chatId, user.id, action, 0);
        if (replyTo) await tg(() => api.deleteMessage(chatId, replyTo));
        await bumpStats(chatId, { spam: 1, ...(res.ok ? { punishments: 1 } : {}) });
        await logEvent({
          api,
          chatId,
          chatTitle: chat.title || '',
          settings,
          entry: {
            type: action,
            userId: user.id,
            userName: fullName(user, locale),
            reason: hit.reason || t(locale, 'bot.join.logReason'),
            filter: 'spamDb',
            by: t(locale, 'bot.join.logBy'),
            ...(res.ok ? {} : { error: res.error }),
          },
        });
        return;
      }
    } catch (error: any) {
      console.warn('[spamdb join]', error?.message || error);
    }
  }

  if (settings.welcome.enabled) {
    try {
      await sendWelcome({ api, chat, chatId, user, settings, replyTo });
    } catch (error: any) {
      console.warn('[welcome]', error?.message || error);
    }
  }
  if (settings.captcha.enabled) {
    try {
      const res = await createCaptcha({ api, chatId, user, settings, replyTo });
      // Если капчу не удалось выдать (нет прав и т.п.) — включаем песочницу, чтобы новичок был под присмотром
      if (res && !res.ok && !res.skipped && settings.sandbox?.enabled) {
        await startTrustForNewMember(chatId, user, settings);
      }
    } catch (error: any) {
      console.warn('[captcha]', error?.message || error);
    }
  } else if (settings.sandbox?.enabled) {
    try {
      await startTrustForNewMember(chatId, user, settings);
    } catch (error: any) {
      console.warn('[sandbox]', error?.message || error);
    }
  }
}
