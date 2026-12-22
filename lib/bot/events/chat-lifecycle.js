import { saveChatInfo, markChatInactive } from '../../chatdata.js';
import { sendHtml } from '../../telegram.js';
import { escapeHtml } from '../../format.js';

export function registerChatLifecycleEvents(bot) {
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
        console.warn('[my_chat_member] mark inactive failed:', error?.message || error);
      }
      return;
    }
    if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'restricted') {
      try {
        await saveChatInfo(chat, { active: true });
      } catch (error) {
        console.warn('[my_chat_member] save chat info failed:', error?.message || error);
      }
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
}
