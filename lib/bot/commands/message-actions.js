import { tg } from '../../telegram.js';
import { escapeHtml, truncate } from '../../format.js';
import { replyHtml, ensureAdmin, logManual, deleteMessagesBatched } from '../helpers.js';

export function registerMessageActionCommands(bot) {
  bot.command('purge', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, с которого начать удаление, и отправьте /purge.');
      return;
    }
    const start = replied.message_id;
    const end = ctx.msg.message_id;
    if (end - start < 1) return;
    if (end - start >= 100) {
      await replyHtml(ctx, `⚠️ Слишком большой диапазон (${end - start + 1} сообщений). Максимум — 100.`);
      return;
    }
    const ids = [];
    for (let id = start; id <= end; id++) ids.push(id);
    const deleted = await deleteMessagesBatched(ctx.api, ctx.chat.id, ids);
    if (deleted === 0) {
      await replyHtml(ctx, '❌ Не удалось удалить сообщения (возможно, они старше 48 часов или у бота нет прав).');
    }
    await logManual(ctx, 'manual_delete', null, `Очищено сообщений: ${deleted}`);
  });

  bot.command('del', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно удалить.');
      return;
    }
    await deleteMessagesBatched(ctx.api, ctx.chat.id, [replied.message_id, ctx.msg.message_id]);
    await logManual(ctx, 'manual_delete', null, 'Удалено сообщение');
  });

  bot.command('pin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно закрепить.');
      return;
    }
    const res = await tg(() => ctx.api.pinChatMessage(ctx.chat.id, replied.message_id, { disable_notification: true }));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось закрепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение закреплено.');
  });

  bot.command('unpin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    const res = replied
      ? await tg(() => ctx.api.unpinChatMessage(ctx.chat.id, replied.message_id))
      : await tg(() => ctx.api.unpinChatMessage(ctx.chat.id));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось открепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение откреплено.');
  });
}
