import { hasMessage, t, DEFAULT_LOCALE } from './i18n/client.ts';

/** Локализованная подпись фильтра по его коду. */
export function filterLabel(filter: unknown, locale: string = DEFAULT_LOCALE): string {
  const key = `filter.${filter}`;
  return hasMessage(key) ? t(locale, key) : String(filter || '');
}

/** Локализованная подпись типа события журнала. */
export function logLabel(type: unknown, locale: string = DEFAULT_LOCALE): string {
  const key = `log.${type}`;
  return hasMessage(key) ? t(locale, key) : String(type || '');
}

// Совместимость со старыми импортами (русские подписи).
export const FILTER_LABELS: Record<string, string> = {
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

export const LOG_LABELS: Record<string, string> = {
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
