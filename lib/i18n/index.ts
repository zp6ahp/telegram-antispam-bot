/* Полный серверный словарь: интерфейс + сообщения бота + ошибки API. */
import { createI18n } from './core.ts';
import common from './messages/common.ts';
import panel from './messages/panel.ts';
import bot from './messages/bot.ts';
import api from './messages/api.ts';

const MESSAGES = Object.assign({}, common, panel, bot, api);
const serverI18n = createI18n(MESSAGES);

export const { hasMessage, messageKeys, t, createT } = serverI18n;
export {
  LOCALES,
  DEFAULT_LOCALE,
  normalizeLocale,
  resolveLocale,
  resolveTelegramLocale,
  resolveRequestLocale,
} from './core.ts';
