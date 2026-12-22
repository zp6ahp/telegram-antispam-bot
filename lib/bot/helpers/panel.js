import { getConfig } from '../../runtime-config.js';
import { getAccessibleChats } from '../../auth.js';
import { isGlobalAdmin } from '../../telegram.js';
import { replyHtml } from './replies.js';

export async function openChatPanel(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Веб-панель недоступна: не задан публичный адрес приложения (<code>APP_URL</code> в панели или переменной окружения).'
    );
  }
  const username = ctx.me?.username;
  if (!username) {
    return replyHtml(ctx, '⚠️ Не удалось определить username бота. Попробуйте позже.');
  }
  const startUrl = `https://t.me/${username}?start=admin`;
  await replyHtml(
    ctx,
    '⚙️ Настройки чата открываются в веб-панели.\n\nНажмите кнопку ниже — откроется личный чат с ботом. Отправьте /admin и нажмите «Открыть панель».',
    { reply_markup: { inline_keyboard: [[{ text: '⚙️ Открыть панель настроек', url: startUrl }]] } }
  );
}

export async function openAdminPanelPrivate(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Не задан публичный адрес приложения (<code>APP_URL</code> в панели или переменной окружения) — веб-панель недоступна.'
    );
  }
  const global = await isGlobalAdmin(ctx.from.id);
  if (!global) {
    let accessible = [];
    try {
      accessible = await getAccessibleChats({ uid: ctx.from.id, global: false });
    } catch {
      accessible = [];
    }
    if (!accessible.length) {
      return replyHtml(
        ctx,
        `⛔ У вас нет прав администратора ни в одном чате с ботом.\nВаш ID: <code>${ctx.from.id}</code>\nЕсли вы владелец бота — добавьте этот ID в переменную <code>ADMIN_IDS</code>.`
      );
    }
  }
  const url = `${appUrl}/admin`;
  const keyboard = [[{ text: '🛡️ Открыть панель', web_app: { url } }]];
  if (global) keyboard.push([{ text: '🌐 Открыть в браузере', url }]);
  await replyHtml(
    ctx,
    '🛡️ <b>Панель управления антиспам-ботом</b>\n\nНажмите кнопку — панель откроется прямо в Telegram и автоматически войдёт под вашим аккаунтом.',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}
