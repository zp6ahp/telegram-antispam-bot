import { getConfig } from '../../runtime-config.js';
import { getSettings, saveSettings } from '../../settings-store.js';
import { escapeHtml } from '../../format.js';
import { replyHtml, ensureAdmin, logManual } from '../helpers.js';

export function registerInfoCommands(bot) {
  bot.command('id', async (ctx) => {
    const lines = [
      `🆔 ID этого чата: <code>${ctx.chat.id}</code>`,
      `👤 Ваш ID: <code>${ctx.from.id}</code>`,
    ];
    const replied = ctx.msg?.reply_to_message?.from;
    if (replied) {
      lines.push(
        `👤 ID пользователя в ответе: <code>${replied.id}</code>${
          replied.username ? ` (@${escapeHtml(replied.username)})` : ''
        }`
      );
    }
    await replyHtml(ctx, lines.join('\n'));
  });

  bot.command('rules', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const settings = await getSettings(ctx.chat.id);
    const text = (settings.rules.text || '').trim();
    if (!text) {
      await replyHtml(ctx, '📜 Правила чата пока не заданы.');
      return;
    }
    const { appUrl } = await getConfig();
    const extra = {};
    if (appUrl) {
      extra.reply_markup = {
        inline_keyboard: [[{ text: '📜 Открыть страницу правил', url: `${appUrl}/rules/${ctx.chat.id}` }]],
      };
    }
    await replyHtml(ctx, `📜 <b>Правила чата</b>\n\n${escapeHtml(text)}`, extra);
  });

  bot.command('setrules', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const text = String(ctx.match || '').trim();
    if (!text) {
      await replyHtml(
        ctx,
        '✏️ Напишите текст правил после команды:\n<code>/setrules 1. Будьте вежливы...</code>\n\nТакже правила можно изменить в веб-панели (/settings).'
      );
      return;
    }
    try {
      await saveSettings(ctx.chat.id, { rules: { text } });
    } catch (error) {
      await replyHtml(
        ctx,
        `❌ Не удалось сохранить правила: ${escapeHtml(String(error?.message || error).slice(0, 200))}`
      );
      return;
    }
    await replyHtml(ctx, '✅ Правила чата обновлены.');
    await logManual(ctx, 'settings', null, 'Обновлены правила чата');
  });
}
