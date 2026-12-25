import type { AsbChatId, AsbLogEntry, AsbMessageContext, AsbSettings, AsbTelegramApi, AsbTelegramUser } from '@/types/domain.ts';
import { getSettings } from '../../settings-store.ts';
import { logEvent } from '../../moderation.ts';
import { tg } from '../../telegram.ts';
import { fullName } from '../../format.ts';
import { moderatorName } from './replies.ts';

/**
 * @param {AsbMessageContext} ctx
 * @param {string} type
 * @param {AsbTelegramUser | null | undefined} user
 * @param {string} reason
 * @param {Partial<AsbLogEntry>} [extra]
 * @param {AsbSettings | null} [preloadedSettings]
 * @returns {Promise<AsbLogEntry | null>}
 */
export async function logManual(
  ctx: AsbMessageContext,
  type: string,
  user: AsbTelegramUser | null | undefined,
  reason: string,
  extra: Partial<AsbLogEntry> = {},
  preloadedSettings: AsbSettings | null = null
): Promise<AsbLogEntry | null> {
  const chatId = ctx.chat.id;
  const settings = preloadedSettings || (await getSettings(chatId));
  return logEvent({
    api: ctx.api,
    chatId,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: {
      type,
      ...(user ? { userId: user.id, userName: fullName(user) } : {}),
      reason,
      by: moderatorName(ctx.from),
      ...extra,
    },
  });
}

export async function deleteMessagesBatched(api: AsbTelegramApi, chatId: AsbChatId, ids: number[]): Promise<number> {
  let deleted = 0;
  const batchSize = 15;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((id) => tg(() => api.deleteMessage(chatId, id))));
    deleted += results.filter((r) => r.ok).length;
    if (i + batchSize < ids.length) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return deleted;
}
