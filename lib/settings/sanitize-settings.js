import { DEFAULT_LOCALE, normalizeLocale, t } from '../i18n/client.js';
import {
  DEFAULT_SETTINGS,
  FILTER_ACTIONS,
  WARN_ACTIONS,
  CAPTCHA_MODES,
  CAPTCHA_FAIL_ACTIONS,
  SPAMDB_ACTIONS,
} from './constants.js';
import { toBool, toInt, toStr, pick, toList } from './primitives.js';
import { normalizeDomain, normalizeIdList } from './normalize.js';

/** @param {any} [raw] @returns {AsbSettings} */
export function sanitizeSettings(raw = {}) {
  const d = DEFAULT_SETTINGS;
  const rawHasKeys = Boolean(raw && typeof raw === 'object' && Object.keys(raw).length > 0);
  // Старые настройки чатов без поля language считаются русскими (сохранение поведения),
  // новые чаты и пустые настройки — английские по умолчанию.
  const language = normalizeLocale(raw?.language) || (rawHasKeys ? 'ru' : DEFAULT_LOCALE);
  const src = (/** @type {any} */ key) => (raw && typeof raw[key] === 'object' && raw[key] !== null ? raw[key] : {});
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
    language,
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
      text: toStr(welcome.text, t(language, 'content.welcome.default'), 1000),
    },

    warnings: {
      max: toInt(warnings.max, 1, 20, d.warnings.max),
      action: pick(warnings.action, WARN_ACTIONS, d.warnings.action),
      muteMinutes: toInt(warnings.muteMinutes, 1, 525600, d.warnings.muteMinutes),
      expireDays: toInt(warnings.expireDays, 1, 365, d.warnings.expireDays),
    },

    rules: {
      text: toStr(rules.text, t(language, 'content.rules.default'), 4000),
    },
  };
}
