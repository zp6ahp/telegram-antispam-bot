import { fullName } from '../../format.js';
import { getChatAdminStatus } from '../../telegram.js';

export function moderatorName(user) {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

export async function replyHtml(ctx, html, extra = {}) {
  try {
    return await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
  } catch (error) {
    console.warn('[reply]', error?.description || error?.message);
    return null;
  }
}

export async function ensureAdmin(ctx) {
  if (!ctx.chat) return false;
  if (ctx.chat.type === 'private') {
    try {
      await ctx.reply('ℹ️ Эта команда работает в групповых чатах.');
    } catch {
      /* ignore */
    }
    return false;
  }
  const status = await getChatAdminStatus(ctx.chat.id, ctx.from.id);
  if (status === 'admin') return true;
  if (status === 'unknown') {
    await replyHtml(ctx, '⚠️ Не удалось проверить права администратора. Попробуйте позже.');
    return false;
  }
  await replyHtml(ctx, '⛔ Эта команда доступна только администраторам чата.');
  return false;
}
