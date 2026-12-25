import { hasMessage, t, DEFAULT_LOCALE } from './i18n/client.js';

/** Локализованная подпись фильтра по его коду. */
export function filterLabel(/** @type {any} */ filter, locale = DEFAULT_LOCALE) {
  const key = `filter.${filter}`;
  return hasMessage(key) ? t(locale, key) : String(filter || '');
}

/** Локализованная подпись типа события журнала. */
export function logLabel(/** @type {any} */ type, locale = DEFAULT_LOCALE) {
  const key = `log.${type}`;
  return hasMessage(key) ? t(locale, key) : String(type || '');
}

// Совместимость со старыми импортами (русские подписи).
export const FILTER_LABELS = {
  links: 'Ссылки',
  stopWords: 'Стоп-слова',
  caps: 'КАПС',
  emoji: 'Эмодзи',
  forwards: 'Пересылки из каналов',
  flood: 'Антифлуд',
  duplicates: 'Дубликаты',
  spamDb: 'База спамеров (CAS / LOLS)',
  sandbox: 'Песочница новичка',
  channelSenders: 'Сообщения от имени каналов',
};

export const LOG_LABELS = {
  delete: 'Удалено сообщение',
  warn: 'Предупреждение',
  warn_max: 'Лимит предупреждений',
  mute: 'Мут',
  unmute: 'Снят мут',
  kick: 'Исключён из чата',
  ban: 'Забанен',
  unban: 'Разбанен',
  captcha_pass: 'Капча пройдена',
  captcha_fail: 'Капча не пройдена',
  report: 'Жалоба на сообщение',
  manual_delete: 'Удалено модератором',
  settings: 'Изменены настройки',
};
