export {
  LANGUAGES,
  FILTER_ACTIONS,
  WARN_ACTIONS,
  CAPTCHA_MODES,
  CAPTCHA_FAIL_ACTIONS,
  SPAMDB_ACTIONS,
  BOT_CLEANUP_SCOPES,
} from './options.ts';
export { DEFAULT_SETTINGS } from './schema.ts';

export const SPAMDB_ACTIONS_RU = {
  ban: 'Забанить',
  kick: 'Исключить из чата (кик)',
};

export const FILTER_ACTIONS_RU = {
  delete: 'Удалять сообщение',
  warn: 'Удалять + предупреждение',
  mute: 'Удалять + мут',
  kick: 'Удалять + исключить',
  ban: 'Удалять + бан',
};

export const WARN_ACTIONS_RU = {
  mute: 'Мут',
  kick: 'Исключить из чата',
  ban: 'Забанить',
};

export const CAPTCHA_MODES_RU = {
  button: 'Кнопка «Я не робот»',
  emoji: 'Нажать на нужный эмодзи',
};

export const CAPTCHA_FAIL_ACTIONS_RU = {
  kick: 'Исключить из чата',
  ban: 'Забанить',
  none: 'Просто снять ограничения',
};
