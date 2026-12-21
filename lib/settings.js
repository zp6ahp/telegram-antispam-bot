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

export function DEFAULT_STATS() {
  return {
    messages: 0,
    spam: 0,
    warns: 0,
    punishments: 0,
    captchaPass: 0,
    captchaFail: 0,
    daily: {},
  };
}

// ---------- primitive sanitizers ----------

function toBool(v, fb) {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === '1' || v === 'on') return true;
  if (v === 'false' || v === 0 || v === '0' || v === 'off') return false;
  return fb;
}

function toNum(v, min, max, fb) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return fb;
  return Math.min(max, Math.max(min, n));
}

function toInt(v, min, max, fb) {
  return Math.round(toNum(v, min, max, fb));
}

function toStr(v, fb, maxLen = 4000) {
  if (typeof v !== 'string') return fb;
  return v.replace(/\r\n/g, '\n').slice(0, maxLen);
}

function pick(v, allowed, fb) {
  return allowed.includes(v) ? v : fb;
}

function toList(v, { max = 500, map = (s) => s.trim() } = {}) {
  let arr;
  if (Array.isArray(v)) arr = v;
  else if (typeof v === 'string') arr = v.split(/[\n,;]+/);
  else arr = [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (item === null || item === undefined) continue;
    let s = String(item).trim();
    if (!s) continue;
    s = map(s);
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function normalizeDomain(value) {
  let d = String(value || '')
    .trim()
    .toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '');
  d = d.replace(/^\*\./, '');
  d = d.replace(/^www\./, '');
  d = d.split(/[/?#]/)[0];
  d = d.replace(/:\d+$/, '');
  if (!d || !/^[a-z0-9.-]+$/.test(d) || !d.includes('.')) return '';
  return d;
}

function normalizeIdList(v) {
  return toList(v, {
    max: 300,
    map: (s) => String(s).replace(/[^\d-]/g, ''),
  }).filter((s) => /^-?\d+$/.test(s));
}

// ---------- settings ----------

export function sanitizeSettings(raw = {}) {
  const d = DEFAULT_SETTINGS;
  const src = (key) => (raw && typeof raw[key] === 'object' && raw[key] !== null ? raw[key] : {});
  const links = src('links');
  const stopWords = src('stopWords');
  const flood = src('flood');
  const duplicates = src('duplicates');
  const caps = src('caps');
  const emoji = src('emoji');
  const forwards = src('forwards');
  const spamDb = src('spamDb');
  const sandbox = src('sandbox');
  const captcha = src('captcha');
  const welcome = src('welcome');
  const warnings = src('warnings');
  const rules = src('rules');

  return {
    enabled: toBool(raw?.enabled, d.enabled),
    exemptAdmins: toBool(raw?.exemptAdmins, d.exemptAdmins),
    deleteSpam: toBool(raw?.deleteSpam, d.deleteSpam),
    silentMode: toBool(raw?.silentMode, d.silentMode),
    logChannelId: toStr(raw?.logChannelId, d.logChannelId, 100).trim(),
    trustedUsers: normalizeIdList(raw?.trustedUsers ?? d.trustedUsers),

    links: {
      enabled: toBool(links.enabled, d.links.enabled),
      action: pick(links.action, FILTER_ACTIONS, d.links.action),
      muteMinutes: toInt(links.muteMinutes, 1, 525600, d.links.muteMinutes),
      allowDomains: toList(links.allowDomains ?? d.links.allowDomains, {
        max: 300,
        map: normalizeDomain,
      }),
      blockUsernames: toBool(links.blockUsernames, d.links.blockUsernames),
      blockInvites: toBool(links.blockInvites, d.links.blockInvites),
      allowEmails: toBool(links.allowEmails, d.links.allowEmails),
    },

    stopWords: {
      enabled: toBool(stopWords.enabled, d.stopWords.enabled),
      action: pick(stopWords.action, FILTER_ACTIONS, d.stopWords.action),
      muteMinutes: toInt(stopWords.muteMinutes, 1, 525600, d.stopWords.muteMinutes),
      matchSubstring: toBool(stopWords.matchSubstring, d.stopWords.matchSubstring),
      useRegex: toBool(stopWords.useRegex, d.stopWords.useRegex),
      words: toList(stopWords.words ?? d.stopWords.words, { max: 1000 }),
    },

    flood: {
      enabled: toBool(flood.enabled, d.flood.enabled),
      count: toInt(flood.count, 2, 100, d.flood.count),
      windowSec: toInt(flood.windowSec, 1, 300, d.flood.windowSec),
      action: pick(flood.action, FILTER_ACTIONS, d.flood.action),
      muteMinutes: toInt(flood.muteMinutes, 1, 525600, d.flood.muteMinutes),
    },

    duplicates: {
      enabled: toBool(duplicates.enabled, d.duplicates.enabled),
      count: toInt(duplicates.count, 2, 50, d.duplicates.count),
      windowSec: toInt(duplicates.windowSec, 5, 3600, d.duplicates.windowSec),
      action: pick(duplicates.action, FILTER_ACTIONS, d.duplicates.action),
      muteMinutes: toInt(duplicates.muteMinutes, 1, 525600, d.duplicates.muteMinutes),
    },

    caps: {
      enabled: toBool(caps.enabled, d.caps.enabled),
      percent: toInt(caps.percent, 50, 100, d.caps.percent),
      minLength: toInt(caps.minLength, 4, 200, d.caps.minLength),
      action: pick(caps.action, FILTER_ACTIONS, d.caps.action),
    },

    emoji: {
      enabled: toBool(emoji.enabled, d.emoji.enabled),
      maxCount: toInt(emoji.maxCount, 1, 200, d.emoji.maxCount),
      action: pick(emoji.action, FILTER_ACTIONS, d.emoji.action),
    },

    forwards: {
      enabled: toBool(forwards.enabled, d.forwards.enabled),
      action: pick(forwards.action, FILTER_ACTIONS, d.forwards.action),
      blockChannelSenders: toBool(forwards.blockChannelSenders, d.forwards.blockChannelSenders),
    },

    spamDb: {
      enabled: toBool(spamDb.enabled, d.spamDb.enabled),
      cas: toBool(spamDb.cas, d.spamDb.cas),
      lols: toBool(spamDb.lols, d.spamDb.lols),
      onJoin: toBool(spamDb.onJoin, d.spamDb.onJoin),
      inSandbox: toBool(spamDb.inSandbox, d.spamDb.inSandbox),
      action: pick(spamDb.action, SPAMDB_ACTIONS, d.spamDb.action),
      cacheMinutes: toInt(spamDb.cacheMinutes, 1, 60, d.spamDb.cacheMinutes),
    },

    sandbox: {
      enabled: toBool(sandbox.enabled, d.sandbox.enabled),
      messagesToTrust: toInt(sandbox.messagesToTrust, 1, 50, d.sandbox.messagesToTrust),
      maxMessageLength: toInt(sandbox.maxMessageLength, 50, 4000, d.sandbox.maxMessageLength),
      blockTelegramLinks: toBool(sandbox.blockTelegramLinks, d.sandbox.blockTelegramLinks),
      blockLinksMentions: toBool(sandbox.blockLinksMentions, d.sandbox.blockLinksMentions),
      blockForwards: toBool(sandbox.blockForwards, d.sandbox.blockForwards),
      blockMedia: toBool(sandbox.blockMedia, d.sandbox.blockMedia),
      checkBio: toBool(sandbox.checkBio, d.sandbox.checkBio),
      action: pick(sandbox.action, FILTER_ACTIONS, d.sandbox.action),
    },

    captcha: {
      enabled: toBool(captcha.enabled, d.captcha.enabled),
      mode: pick(captcha.mode, CAPTCHA_MODES, d.captcha.mode),
      timeoutSec: toInt(captcha.timeoutSec, 35, 3600, d.captcha.timeoutSec),
      failAction: pick(captcha.failAction, CAPTCHA_FAIL_ACTIONS, d.captcha.failAction),
    },

    welcome: {
      enabled: toBool(welcome.enabled, d.welcome.enabled),
      text: toStr(welcome.text, d.welcome.text, 1000),
    },

    warnings: {
      max: toInt(warnings.max, 1, 20, d.warnings.max),
      action: pick(warnings.action, WARN_ACTIONS, d.warnings.action),
      muteMinutes: toInt(warnings.muteMinutes, 1, 525600, d.warnings.muteMinutes),
      expireDays: toInt(warnings.expireDays, 1, 365, d.warnings.expireDays),
    },

    rules: {
      text: toStr(rules.text, d.rules.text, 4000),
    },
  };
}

/** Накладывает частичное обновление (patch) на текущие настройки и валидирует результат. */
export function mergeSettings(current, patch) {
  const base = sanitizeSettings(current || {});
  if (!patch || typeof patch !== 'object') return base;
  const merged = { ...base };
  const scalarKeys = ['enabled', 'exemptAdmins', 'deleteSpam', 'silentMode', 'logChannelId', 'trustedUsers'];
  for (const key of scalarKeys) {
    if (key in patch) merged[key] = patch[key];
  }
  const sectionKeys = [
    'links',
    'stopWords',
    'flood',
    'duplicates',
    'caps',
    'emoji',
    'forwards',
    'spamDb',
    'sandbox',
    'captcha',
    'welcome',
    'warnings',
    'rules',
  ];
  for (const key of sectionKeys) {
    if (patch[key] && typeof patch[key] === 'object') {
      merged[key] = { ...base[key], ...patch[key] };
    }
  }
  return sanitizeSettings(merged);
}

export function sanitizeStats(raw = {}) {
  const d = DEFAULT_STATS();
  const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const daily = {};
  if (raw && raw.daily && typeof raw.daily === 'object') {
    for (const [day, val] of Object.entries(raw.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !val || typeof val !== 'object') continue;
      daily[day] = {
        messages: num(val.messages),
        spam: num(val.spam),
        warns: num(val.warns),
        punishments: num(val.punishments),
      };
    }
  }
  return {
    messages: num(raw?.messages),
    spam: num(raw?.spam),
    warns: num(raw?.warns),
    punishments: num(raw?.punishments),
    captchaPass: num(raw?.captchaPass),
    captchaFail: num(raw?.captchaFail),
    daily,
  };
}

/** Обрезает дневную статистику, оставляя последние days дней. */
export function pruneDaily(daily, days = 14) {
  const cutoff = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const out = {};
  for (const [day, val] of Object.entries(daily || {})) {
    if (day >= cutoff) out[day] = val;
  }
  return out;
}
