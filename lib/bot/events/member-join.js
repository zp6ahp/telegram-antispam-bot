import { handleNewMember } from '../join.js';

export function registerMemberJoinEvents(/** @type {any} */ bot) {
  bot.on('chat_member', async (/** @type {any} */ ctx) => {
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
    } catch (/** @type {any} */ error) {
      console.warn('[chat_member]', error?.message || error);
    }
  });
}
