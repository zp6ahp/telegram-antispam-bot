/* Клиентский словарь: только строки интерфейса (common + panel), без сообщений бота и API. */
import { createI18n } from './core.ts';
import common from './messages/common.ts';
import panel from './messages/panel.ts';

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
} from './core.ts';
