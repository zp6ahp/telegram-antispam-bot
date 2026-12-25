import { handleNewMember } from '../join.ts';

/** @param {AsbBotRegistrar} bot */
export function registerMemberJoinEvents(bot: AsbBotRegistrar): void {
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
    } catch (error: any) {
      console.warn('[chat_member]', error?.message || error);
    }
  });
}
