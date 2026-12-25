import { t } from '../i18n/index.ts';

const COMMAND_KEYS: [string, string][] = [
  ['help', 'bot.command.help'],
  ['rules', 'bot.command.rules'],
  ['report', 'bot.command.report'],
  ['warns', 'bot.command.warns'],
  ['id', 'bot.command.id'],
  ['settings', 'bot.command.settings'],
  ['admin', 'bot.command.admin'],
];

/** Команды бота для указанной локали (en/ru/es). */
export function getBotCommands(locale: string = 'en'): { command: string; description: string }[] {
  return COMMAND_KEYS.map(([command, key]) => ({ command, description: t(locale, key) }));
}

export const BOT_COMMANDS = getBotCommands('en');

export const ALLOWED_UPDATES: string[] = [
  'message',
  'edited_message',
  'callback_query',
  'my_chat_member',
  'chat_member',
];
