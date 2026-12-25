// @ts-check
import { getSettings } from '../../settings-store.js';
import { logEvent } from '../../moderation.js';
import { tg } from '../../telegram.js';
import { fullName } from '../../format.js';
import { moderatorName } from './replies.js';

/** @param {any} ctx @param {any} type @param {any} user @param {any} reason @param {Record<string, any>} [extra] @param {any} [preloadedSettings] @returns {Promise<any>} */
export async function logManual(ctx, type, user, reason, extra = {}, preloadedSettings = null) {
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

/** @param {any} api @param {any} chatId @param {any[]} ids @returns {Promise<number>} */
export async function deleteMessagesBatched(api, chatId, ids) {
  let deleted = 0;
  const batchSize = 15;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((/** @type {any} */ id) => tg(() => api.deleteMessage(chatId, id))));
    deleted += results.filter((r) => r.ok).length;
    if (i + batchSize < ids.length) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return deleted;
}
