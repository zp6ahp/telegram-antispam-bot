import type { AsbCaptchaRecord, AsbChatId, AsbTelegramApi, AsbTelegramMessage } from '@/types/domain.ts';
import { tg } from '../../telegram.ts';

/** Удаляет сообщение пользователя с активной капчей и сообщает, что сообщение заблокировано. */
/**
 * @returns {Promise<boolean>}
 */
export async function blockIfPendingCaptcha({
  api,
  chatId,
  msg,
  pending,
}: {
  api: AsbTelegramApi;
  chatId: AsbChatId;
  msg: AsbTelegramMessage;
  pending: (AsbCaptchaRecord & { expired: boolean }) | null;
}): Promise<boolean> {
  if (!pending) return false;
  if (!pending.expired) {
    await tg(() => api.deleteMessage(chatId, msg.message_id));
  }
  return true;
}
