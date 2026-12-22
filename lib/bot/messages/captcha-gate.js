import { tg } from '../../telegram.js';

/** Удаляет сообщение пользователя с активной капчей и сообщает, что сообщение заблокировано. */
export async function blockIfPendingCaptcha({ api, chatId, msg, pending }) {
  if (!pending) return false;
  if (!pending.expired) {
    await tg(() => api.deleteMessage(chatId, msg.message_id));
  }
  return true;
}
