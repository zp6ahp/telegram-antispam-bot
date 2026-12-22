import { Bot } from 'grammy';
import { getConfig } from './runtime-config.js';
import { getApi } from './telegram.js';
import { getSettings } from './settings-store.js';
import { processExpiredCaptchas } from './captcha.js';
import { registerCommands } from './bot/commands.js';
import { registerEvents } from './bot/events.js';

const g = globalThis;

function registerHandlers(bot) {
  bot.catch((err) => {
    console.error(
      '[bot] unhandled error:',
      err?.error?.description || err?.error?.message || err?.message || err
    );
  });
  registerCommands(bot);
  registerEvents(bot);
}

export async function getBot() {
  const { botToken } = await getConfig();
  if (!botToken) throw new Error('Токен бота не задан. Укажите его в админке: «Настройки бота».');
  if (!g.__asbBot || g.__asbBotToken !== botToken) {
    const bot = new Bot(botToken);
    registerHandlers(bot);
    g.__asbBot = bot;
    g.__asbBotToken = botToken;
    g.__asbBotInit = bot
      .init()
      .then(() => bot)
      .catch((error) => {
        g.__asbBot = null;
        g.__asbBotToken = null;
        throw error;
      });
  }
  return g.__asbBotInit;
}

/** Точка входа для вебхука Telegram. */
export async function handleUpdate(update) {
  const bot = await getBot();

  // Ленивая очистка просроченных капч при любом обновлении в чате
  const chat =
    update?.message?.chat ||
    update?.edited_message?.chat ||
    update?.callback_query?.message?.chat ||
    update?.chat_member?.chat ||
    update?.my_chat_member?.chat;
  // Для callback капчи не удаляем просроченную запись заранее: обработчик должен
  // успеть вернуть пользователю «Время вышло» и уже затем применить failAction.
  const isCaptchaCallback = Boolean(update?.callback_query?.data?.startsWith?.('cap:'));
  if (chat && ['group', 'supergroup'].includes(chat.type) && !isCaptchaCallback) {
    try {
      const settings = await getSettings(chat.id);
      // Если модерация или капча выключены — только снимаем ограничения, без наказаний.
      const captchaSettings =
        settings.enabled && settings.captcha?.enabled
          ? settings
          : { ...settings, captcha: { ...(settings.captcha || {}), failAction: 'none' } };
      await processExpiredCaptchas({
        api: await getApi(),
        chatId: chat.id,
        chatTitle: chat.title || '',
        settings: captchaSettings,
      });
    } catch (error) {
      console.warn('[cleanup]', error?.message || error);
    }
  }

  await bot.handleUpdate(update);
}
