import { handleMessage } from '../messages.js';

export function registerMessageEvents(/** @type {any} */ bot) {
  bot.on('message', handleMessage);
  // Редактирование сообщения тоже проверяем: спам можно дописать после отправки.
  bot.on('edited_message', handleMessage);
}
