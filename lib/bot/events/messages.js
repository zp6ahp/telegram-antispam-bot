import { handleMessage } from '../messages.js';

/** @param {AsbBotRegistrar} bot */
export function registerMessageEvents(bot) {
  bot.on('message', handleMessage);
  // Редактирование сообщения тоже проверяем: спам можно дописать после отправки.
  bot.on('edited_message', handleMessage);
}
