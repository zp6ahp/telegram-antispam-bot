import { getSettings } from '../settings-store.js';
import { saveChatInfo, markChatInactive } from '../chatdata.js';
import { sendHtml } from '../telegram.js';
import { handleCaptchaCallback, processExpiredCaptchas } from '../captcha.js';
import { escapeHtml } from '../format.js';
import { handleNewMember } from './join.js';
import { handleMessage } from './messages.js';

export function registerEvents(bot) {
  bot.callbackQuery(/^cap:/, async (ctx) => {
    const message = ctx.callbackQuery.message;
    const chat = message?.chat;
    const user = ctx.callbackQuery.from;
    if (!chat) {
      await ctx.answerCallbackQuery({ text: 'Чат не найден.' }).catch(() => {});
      return;
    }
    try {
      const res = await handleCaptchaCallback({
        api: ctx.api,
        chatId: chat.id,
        chatTitle: chat.title || '',
        user,
        data: ctx.callbackQuery.data,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
        const settings = await getSettings(chat.id);
        const captchaSettings =
          settings.enabled && settings.captcha?.enabled
            ? settings
            : { ...settings, captcha: { ...(settings.captcha || {}), failAction: 'none' } };
        await processExpiredCaptchas({
          api: ctx.api,
          chatId: chat.id,
          chatTitle: chat.title || '',
          settings: captchaSettings,
        });
      }
    } catch (error) {
      console.error('[captcha callback]', error);
      await ctx
        .answerCallbackQuery({ text: 'Ошибка, попробуйте позже.' })
        .catch(() => {});
    }
  });

  bot.on('my_chat_member', async (ctx) => {
    const upd = ctx.myChatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldStatus = upd.old_chat_member?.status;
    const newStatus = upd.new_chat_member?.status;

    if (newStatus === 'left' || newStatus === 'kicked') {
      await markChatInactive(chat.id);
      return;
    }
    if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'restricted') {
      await saveChatInfo(chat, { active: true });
      const wasAbsent = oldStatus === 'left' || oldStatus === 'kicked';
      if (wasAbsent) {
        const text = `👋 Спасибо, что добавили меня в чат «${escapeHtml(
          (chat.title || '').slice(0, 100)
        )}»!\n\nЯ помогаю бороться со спамом: ссылки, стоп-слова, флуд, КАПС, эмодзи, пересылки из каналов и капча для новичков.\n\n⚠️ Чтобы я видел все сообщения и мог удалять их, выдайте мне права администратора.\n⚙️ Настройка фильтров: /settings (для администраторов чата).\n📖 Справка: /help`;
        await sendHtml(ctx.api, chat.id, text);
      } else if (newStatus === 'administrator' && oldStatus === 'member') {
        await sendHtml(
          ctx.api,
          chat.id,
          '✅ Права администратора получены. Теперь я могу удалять сообщения, ограничивать и блокировать нарушителей.\n⚙️ Настройка: /settings'
        );
      }
    }
  });

  bot.on('chat_member', async (ctx) => {
    const upd = ctx.chatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldM = upd.old_chat_member;
    const newM = upd.new_chat_member;
    if (!newM) return;
    const oldStatus = oldM?.status;
    const wasOut = oldStatus === 'left' || oldStatus === 'kicked';
    const joined =
      wasOut && (newM.status === 'member' || (newM.status === 'restricted' && newM.is_member));
    if (!joined) return;
    try {
      await handleNewMember({ api: ctx.api, chat, user: newM.user, replyTo: null });
    } catch (error) {
      console.warn('[chat_member]', error?.message || error);
    }
  });

  bot.on('message', handleMessage);
  // Редактирование сообщения тоже проверяем: спам можно дописать после отправки.
  bot.on('edited_message', handleMessage);
}
