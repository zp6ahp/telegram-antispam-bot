import { Bot } from 'grammy';
import type { Update } from 'grammy/types';
import type { AsbBotRegistrar, AsbTelegramChat } from '@/types/domain.ts';
import { getConfig } from './runtime-config.ts';
import { cleanupExpiredCaptchasIfNeeded } from './captcha/lazy-cleanup.ts';
import { errorMessage } from './errors.ts';
import { processBotMessageDeletions } from './bot-cleanup.ts';
import { getApi } from './telegram.ts';
import { registerCommands } from './bot/commands.ts';
import { registerEvents } from './bot/events.ts';
import { logger } from './logger.ts';

const g = globalThis;

function registerHandlers(bot: Bot) {
  bot.catch((err) => {
    const e = err as { error?: { description?: string; message?: string }; message?: string };
    logger.error('[bot] unhandled error:', e?.error?.description || e?.error?.message || e?.message || err);
  });
  // grammY Bot с его строгими Context-типами приводится к минимальному AsbBotRegistrar;
  // совместимость имён методов проверяется в types/api-contract.ts.
  registerCommands(bot as unknown as AsbBotRegistrar);
  registerEvents(bot as unknown as AsbBotRegistrar);
}

export async function getBot(): Promise<Bot> {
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
        g.__asbBot = undefined;
        g.__asbBotToken = null;
        g.__asbBotInit = undefined;
        throw error;
      });
  }
  const init = g.__asbBotInit;
  if (!init) throw new Error('Не удалось инициализировать бота.');
  return init;
}

/** Точка входа для вебхука Telegram. */
let lastDeletionSweepAt = 0;
const DELETION_SWEEP_INTERVAL_MS = 10000;

async function sweepDueDeletions(): Promise<void> {
  const now = Date.now();
  if (now - lastDeletionSweepAt < DELETION_SWEEP_INTERVAL_MS) return;
  lastDeletionSweepAt = now;
  try {
    const api = await getApi();
    await processBotMessageDeletions(api, now, { waitMs: 0 });
  } catch {
    // Нет токена/Redis или очередь уже обрабатывает cron — повторим позже.
  }
}

export async function handleUpdate(update: Update): Promise<void> {
  const bot = await getBot();
  await sweepDueDeletions();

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
      await cleanupExpiredCaptchasIfNeeded({ chat: chat as unknown as AsbTelegramChat });
    } catch (error) {
      logger.warn('[cleanup]', errorMessage(error));
    }
  }

  await bot.handleUpdate(update);
}
