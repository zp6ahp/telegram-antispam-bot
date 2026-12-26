import * as v from 'valibot';
import { normalizeLocale, t } from '../i18n/client.ts';
import {
  CAPTCHA_FAIL_ACTIONS,
  CAPTCHA_MODES,
  FILTER_ACTIONS,
  LANGUAGES,
  SPAMDB_ACTIONS,
  BOT_CLEANUP_SCOPES,
  WARN_ACTIONS,
  type FilterAction,
  type Locale,
} from './options.ts';
import { pick, toBool, toInt, toList, toStr } from './primitives.ts';
import { normalizeDomain, normalizeIdList } from './normalize.ts';

const DEFAULT_ALLOW_DOMAINS = [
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
];

const DEFAULT_STOP_WORDS = [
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
];

const DEFAULT_LINKS = {
  enabled: true,
  action: 'delete' as FilterAction,
  muteMinutes: 60,
  allowDomains: DEFAULT_ALLOW_DOMAINS,
  blockUsernames: false,
  blockInvites: true,
  allowEmails: true,
};

const DEFAULT_STOP_WORDS_SECTION = {
  enabled: true,
  action: 'warn' as FilterAction,
  muteMinutes: 60,
  matchSubstring: true,
  useRegex: false,
  words: DEFAULT_STOP_WORDS,
};

const DEFAULT_FLOOD = {
  enabled: true,
  count: 6,
  windowSec: 10,
  action: 'mute' as FilterAction,
  muteMinutes: 10,
};

const DEFAULT_DUPLICATES = {
  enabled: true,
  count: 3,
  windowSec: 60,
  action: 'mute' as FilterAction,
  muteMinutes: 30,
};

const DEFAULT_CAPS = { enabled: true, percent: 75, minLength: 12, action: 'warn' as FilterAction };

const DEFAULT_EMOJI = { enabled: true, maxCount: 12, action: 'delete' as FilterAction };

const DEFAULT_FORWARDS = { enabled: false, action: 'delete' as FilterAction, blockChannelSenders: true };

const DEFAULT_SPAMDB = {
  enabled: true,
  cas: true,
  lols: true,
  onJoin: true,
  inSandbox: true,
  action: 'ban' as const,
  cacheMinutes: 10,
};

const DEFAULT_SANDBOX = {
  enabled: true,
  messagesToTrust: 3,
  maxMessageLength: 300,
  blockTelegramLinks: true,
  blockLinksMentions: true,
  blockForwards: true,
  blockMedia: true,
  checkBio: true,
  action: 'delete' as FilterAction,
};

const DEFAULT_CAPTCHA = {
  enabled: true,
  mode: 'button' as const,
  timeoutSec: 90,
  failAction: 'kick' as const,
};

const DEFAULT_BOT_CLEANUP = {
  enabled: false,
  minutes: 60,
  scope: 'join' as const,
};

const DEFAULT_WARNINGS = {
  max: 3,
  action: 'mute' as const,
  muteMinutes: 60,
  expireDays: 14,
};

const toSection = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Приводит произвольный вход к плоскому объекту с заполненными секциями (для v.object). */
function normalizeInput(raw: unknown): Record<string, unknown> {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...src };
  for (const key of ['language', 'enabled', 'exemptAdmins', 'deleteSpam', 'silentMode', 'logChannelId', 'trustedUsers']) {
    if (!(key in out)) out[key] = undefined;
  }
  out.links = { ...DEFAULT_LINKS, ...toSection(src.links) };
  out.stopWords = { ...DEFAULT_STOP_WORDS_SECTION, ...toSection(src.stopWords) };
  out.flood = { ...DEFAULT_FLOOD, ...toSection(src.flood) };
  out.duplicates = { ...DEFAULT_DUPLICATES, ...toSection(src.duplicates) };
  out.caps = { ...DEFAULT_CAPS, ...toSection(src.caps) };
  out.emoji = { ...DEFAULT_EMOJI, ...toSection(src.emoji) };
  out.forwards = { ...DEFAULT_FORWARDS, ...toSection(src.forwards) };
  out.spamDb = { ...DEFAULT_SPAMDB, ...toSection(src.spamDb) };
  out.sandbox = { ...DEFAULT_SANDBOX, ...toSection(src.sandbox) };
  out.captcha = { ...DEFAULT_CAPTCHA, ...toSection(src.captcha) };
  out.botCleanup = { ...DEFAULT_BOT_CLEANUP, ...toSection(src.botCleanup) };
  out.welcome = { enabled: true, text: undefined, ...toSection(src.welcome) };
  out.warnings = { ...DEFAULT_WARNINGS, ...toSection(src.warnings) };
  out.rules = { text: undefined, ...toSection(src.rules) };
  return out;
}

function boolField(fallback: boolean) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => toBool(value, fallback)),
    v.boolean()
  );
}

function intField(min: number, max: number, fallback: number) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => toInt(value, min, max, fallback)),
    v.number()
  );
}

function strField(fallback: string, maxLen: number, trim = false) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => {
      const s = toStr(value, fallback, maxLen);
      return trim ? s.trim() : s;
    }),
    v.string()
  );
}

function pickField<T extends string>(allowed: readonly T[], fallback: T) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => pick(value, allowed, fallback)),
    v.picklist(allowed)
  );
}

function listField(fallback: readonly string[], max: number, map?: (s: string) => string) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => toList(value ?? fallback, { max, ...(map ? { map } : {}) })),
    v.array(v.string())
  );
}

function languageField(locale: string) {
  return v.pipe(
    v.unknown(),
    v.transform((value) => (normalizeLocale(value) || locale) as Locale),
    v.picklist(LANGUAGES)
  );
}

/**
 * Valibot-схема настроек чата: единый источник правды для дефолтов, коэрсинга и типов.
 * Язык влияет только на дефолтные тексты приветствия/правил (welcome.text, rules.text).
 */
export function createSettingsSchema(locale: string) {
  const defaultWelcomeText = t(locale, 'content.welcome.default');
  const defaultRulesText = t(locale, 'content.rules.default');

  return v.pipe(
    v.unknown(),
    v.transform(normalizeInput),
    v.object({
      language: languageField(locale),
      enabled: boolField(true),
      exemptAdmins: boolField(true),
      deleteSpam: boolField(true),
      silentMode: boolField(false),
      logChannelId: strField('', 100, true),
      trustedUsers: v.pipe(
        v.unknown(),
        v.transform((value) => normalizeIdList(value ?? [])),
        v.array(v.string())
      ),

      links: v.object({
        enabled: boolField(DEFAULT_LINKS.enabled),
        action: pickField(FILTER_ACTIONS, DEFAULT_LINKS.action),
        muteMinutes: intField(1, 525600, DEFAULT_LINKS.muteMinutes),
        allowDomains: listField(DEFAULT_LINKS.allowDomains, 300, normalizeDomain),
        blockUsernames: boolField(DEFAULT_LINKS.blockUsernames),
        blockInvites: boolField(DEFAULT_LINKS.blockInvites),
        allowEmails: boolField(DEFAULT_LINKS.allowEmails),
      }),

      stopWords: v.object({
        enabled: boolField(DEFAULT_STOP_WORDS_SECTION.enabled),
        action: pickField(FILTER_ACTIONS, DEFAULT_STOP_WORDS_SECTION.action),
        muteMinutes: intField(1, 525600, DEFAULT_STOP_WORDS_SECTION.muteMinutes),
        matchSubstring: boolField(DEFAULT_STOP_WORDS_SECTION.matchSubstring),
        useRegex: boolField(DEFAULT_STOP_WORDS_SECTION.useRegex),
        words: listField(DEFAULT_STOP_WORDS_SECTION.words, 1000),
      }),

      flood: v.object({
        enabled: boolField(DEFAULT_FLOOD.enabled),
        count: intField(2, 100, DEFAULT_FLOOD.count),
        windowSec: intField(1, 300, DEFAULT_FLOOD.windowSec),
        action: pickField(FILTER_ACTIONS, DEFAULT_FLOOD.action),
        muteMinutes: intField(1, 525600, DEFAULT_FLOOD.muteMinutes),
      }),

      duplicates: v.object({
        enabled: boolField(DEFAULT_DUPLICATES.enabled),
        count: intField(2, 50, DEFAULT_DUPLICATES.count),
        windowSec: intField(5, 3600, DEFAULT_DUPLICATES.windowSec),
        action: pickField(FILTER_ACTIONS, DEFAULT_DUPLICATES.action),
        muteMinutes: intField(1, 525600, DEFAULT_DUPLICATES.muteMinutes),
      }),

      caps: v.object({
        enabled: boolField(DEFAULT_CAPS.enabled),
        percent: intField(50, 100, DEFAULT_CAPS.percent),
        minLength: intField(4, 200, DEFAULT_CAPS.minLength),
        action: pickField(FILTER_ACTIONS, DEFAULT_CAPS.action),
      }),

      emoji: v.object({
        enabled: boolField(DEFAULT_EMOJI.enabled),
        maxCount: intField(1, 200, DEFAULT_EMOJI.maxCount),
        action: pickField(FILTER_ACTIONS, DEFAULT_EMOJI.action),
      }),

      forwards: v.object({
        enabled: boolField(DEFAULT_FORWARDS.enabled),
        action: pickField(FILTER_ACTIONS, DEFAULT_FORWARDS.action),
        blockChannelSenders: boolField(DEFAULT_FORWARDS.blockChannelSenders),
      }),

      spamDb: v.object({
        enabled: boolField(DEFAULT_SPAMDB.enabled),
        cas: boolField(DEFAULT_SPAMDB.cas),
        lols: boolField(DEFAULT_SPAMDB.lols),
        onJoin: boolField(DEFAULT_SPAMDB.onJoin),
        inSandbox: boolField(DEFAULT_SPAMDB.inSandbox),
        action: pickField(SPAMDB_ACTIONS, DEFAULT_SPAMDB.action),
        cacheMinutes: intField(1, 60, DEFAULT_SPAMDB.cacheMinutes),
      }),

      sandbox: v.object({
        enabled: boolField(DEFAULT_SANDBOX.enabled),
        messagesToTrust: intField(1, 50, DEFAULT_SANDBOX.messagesToTrust),
        maxMessageLength: intField(50, 4000, DEFAULT_SANDBOX.maxMessageLength),
        blockTelegramLinks: boolField(DEFAULT_SANDBOX.blockTelegramLinks),
        blockLinksMentions: boolField(DEFAULT_SANDBOX.blockLinksMentions),
        blockForwards: boolField(DEFAULT_SANDBOX.blockForwards),
        blockMedia: boolField(DEFAULT_SANDBOX.blockMedia),
        checkBio: boolField(DEFAULT_SANDBOX.checkBio),
        action: pickField(FILTER_ACTIONS, DEFAULT_SANDBOX.action),
      }),

      captcha: v.object({
        enabled: boolField(DEFAULT_CAPTCHA.enabled),
        mode: pickField(CAPTCHA_MODES, DEFAULT_CAPTCHA.mode),
        timeoutSec: intField(35, 3600, DEFAULT_CAPTCHA.timeoutSec),
        failAction: pickField(CAPTCHA_FAIL_ACTIONS, DEFAULT_CAPTCHA.failAction),
      }),

      welcome: v.object({
        enabled: boolField(true),
        text: strField(defaultWelcomeText, 1000),
      }),

      botCleanup: v.object({
        enabled: boolField(DEFAULT_BOT_CLEANUP.enabled),
        minutes: intField(1, 10080, DEFAULT_BOT_CLEANUP.minutes),
        scope: pickField(BOT_CLEANUP_SCOPES, DEFAULT_BOT_CLEANUP.scope),
      }),

      warnings: v.object({
        max: intField(1, 20, DEFAULT_WARNINGS.max),
        action: pickField(WARN_ACTIONS, DEFAULT_WARNINGS.action),
        muteMinutes: intField(1, 525600, DEFAULT_WARNINGS.muteMinutes),
        expireDays: intField(1, 365, DEFAULT_WARNINGS.expireDays),
      }),

      rules: v.object({
        text: strField(defaultRulesText, 4000),
      }),
    })
  );
}

export type Settings = v.InferOutput<ReturnType<typeof createSettingsSchema>>;
export type SettingsSection =
  | Settings['links']
  | Settings['stopWords']
  | Settings['flood']
  | Settings['duplicates']
  | Settings['caps']
  | Settings['emoji']
  | Settings['forwards']
  | Settings['spamDb']
  | Settings['sandbox'];

export const DEFAULT_SETTINGS: Settings = v.parse(createSettingsSchema('en'), {});
