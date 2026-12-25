import type { AsbBotRegistrar } from '@/types/domain.ts';
import { handleMessage } from '../messages.ts';
export function registerMessageEvents(bot: AsbBotRegistrar): void {
  bot.on('message', handleMessage);
  // Редактирование сообщения тоже проверяем: спам можно дописать после отправки.
  bot.on('edited_message', handleMessage);
}
