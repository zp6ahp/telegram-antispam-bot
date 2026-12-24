/* Клиентский словарь: только строки интерфейса (common + panel), без сообщений бота и API. */
import { createI18n } from './core.js';
import common from './messages/common.js';
import panel from './messages/panel.js';

const CLIENT_MESSAGES = Object.assign({}, common, panel);
const clientI18n = createI18n(CLIENT_MESSAGES);

export const { hasMessage, messageKeys, t, createT } = clientI18n;
export {
  LOCALES,
  DEFAULT_LOCALE,
  normalizeLocale,
  resolveLocale,
  resolveTelegramLocale,
  resolveRequestLocale,
} from './core.js';
