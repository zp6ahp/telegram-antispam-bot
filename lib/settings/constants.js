export const FILTER_ACTIONS = ['delete', 'warn', 'mute', 'kick', 'ban'];
export const WARN_ACTIONS = ['mute', 'kick', 'ban'];
export const CAPTCHA_MODES = ['button', 'emoji'];
export const CAPTCHA_FAIL_ACTIONS = ['kick', 'ban', 'none'];
export const SPAMDB_ACTIONS = ['ban', 'kick'];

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

export const DEFAULT_SETTINGS = {
  enabled: true,
  exemptAdmins: true,
  deleteSpam: true,
  silentMode: false,
  logChannelId: '',
  trustedUsers: [],
  links: {
    enabled: true,
    action: 'delete',
    muteMinutes: 60,
    allowDomains: [
      'youtube.com',
      'youtu.be',
      'github.com',
      'wikipedia.org',
      'vk.com',
      'rutube.ru',
      'dzen.ru',
      'ozon.ru',
      'wildberries.ru',
      'avito.ru',
      'gosuslugi.ru',
      'sberbank.ru',
      'yandex.ru',
      'mail.ru',
    ],
    blockUsernames: false,
    blockInvites: true,
    allowEmails: true,
  },
  stopWords: {
    enabled: true,
    action: 'warn',
    muteMinutes: 60,
    matchSubstring: true,
    useRegex: false,
    words: [
      'казино',
      'букмекер',
      'промокод',
      'микрозайм',
      'займ онлайн',
      'ставки на спорт',
      'заработок без вложений',
      'подписывайтесь на канал',
      'переходите по ссылке',
      'пиши в лс',
      'пиши в личку',
      'мефедрон',
      'наркотик',
    ],
  },
  flood: {
    enabled: true,
    count: 6,
    windowSec: 10,
    action: 'mute',
    muteMinutes: 10,
  },
  duplicates: {
    enabled: true,
    count: 3,
    windowSec: 60,
    action: 'mute',
    muteMinutes: 30,
  },
  caps: {
    enabled: true,
    percent: 75,
    minLength: 12,
    action: 'warn',
  },
  emoji: {
    enabled: true,
    maxCount: 12,
    action: 'delete',
  },
  forwards: {
    enabled: false,
    action: 'delete',
    blockChannelSenders: true,
  },
  spamDb: {
    enabled: true,
    cas: true,
    lols: true,
    onJoin: true,
    inSandbox: true,
    action: 'ban',
    cacheMinutes: 10,
  },
  sandbox: {
    enabled: true,
    messagesToTrust: 3,
    maxMessageLength: 300,
    blockTelegramLinks: true,
    blockLinksMentions: true,
    blockForwards: true,
    blockMedia: true,
    checkBio: true,
    action: 'delete',
  },
  captcha: {
    enabled: true,
    mode: 'button',
    timeoutSec: 90,
    failAction: 'kick',
  },
  welcome: {
    enabled: true,
    text: '👋 Добро пожаловать, {name}!\nПожалуйста, ознакомьтесь с <a href="{rules_url}">правилами</a> чата.',
  },
  warnings: {
    max: 3,
    action: 'mute',
    muteMinutes: 60,
    expireDays: 14,
  },
  rules: {
    text: '1. Без спама, рекламы и ссылок.\n2. Без оскорблений и токсичности.\n3. Только по теме чата.\n4. Уважайте других участников.',
  },
};
