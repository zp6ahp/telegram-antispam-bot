import test from 'node:test';
import assert from 'node:assert/strict';

const { sanitizeSettings } = await import('../lib/settings/sanitize-settings.ts');
const { createSettingsSchema, DEFAULT_SETTINGS } = await import('../lib/settings/schema.ts');
const { mergeSettings } = await import('../lib/settings/merge.ts');
const { isDefaultTemplate, localizedTemplate, swapDefaultTemplates } = await import('../lib/settings/templates.ts');
const { normalizeDomain, normalizeIdList } = await import('../lib/settings/normalize.ts');
const { t, DEFAULT_LOCALE } = await import('../lib/i18n/index.js');
const v = await import('valibot');

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('Valibot settings schema: garbage inputs, language detection and all sections', () => {
  const empty = sanitizeSettings();
  check('empty settings use DEFAULT_LOCALE and locale templates',
    empty.language === DEFAULT_LOCALE && empty.welcome.text === t(DEFAULT_LOCALE, 'content.welcome.default') &&
      empty.rules.text === t(DEFAULT_LOCALE, 'content.rules.default'), JSON.stringify(empty.language));
  check('DEFAULT_SETTINGS always en', DEFAULT_SETTINGS.language === 'en' && /Welcome/.test(DEFAULT_SETTINGS.welcome.text) && /No spam/.test(DEFAULT_SETTINGS.rules.text));

  check('garbage inputs return defaults',
    sanitizeSettings(null).language === DEFAULT_LOCALE && sanitizeSettings('str').enabled === true &&
      sanitizeSettings([1, 2]).language === 'ru' && sanitizeSettings(42).welcome.enabled === true);
  check('non-empty legacy settings without language -> ru', sanitizeSettings({ enabled: true }).language === 'ru');
  check('explicit regional language normalized', sanitizeSettings({ language: 'es-MX', enabled: true }).language === 'es');
  check('invalid language with keys -> ru', sanitizeSettings({ language: 'de', enabled: true }).language === 'ru');
  check('null sections handled', sanitizeSettings({ language: 'en', links: null, stopWords: [], captcha: 'x' }).links.enabled === true);

  const raw = {
    language: 'en',
    enabled: '0', exemptAdmins: 1, deleteSpam: 'off', silentMode: 'on',
    logChannelId: `${'x'.repeat(120)}  `,
    trustedUsers: '123, abc, 456;123, -7',
    links: {
      enabled: 'true', action: 'mute', muteMinutes: '15', allowDomains: 'https://www.Example.com/path, example.com, *.foo.org:8080, localhost',
      blockUsernames: 1, blockInvites: 0, allowEmails: 'false',
    },
    stopWords: { action: 'kick', muteMinutes: 0, matchSubstring: 'off', useRegex: 'on', words: 'казино\nКАЗИНО, спам' },
    flood: { count: 500, windowSec: 0, action: 'warn', muteMinutes: 'abc' },
    duplicates: { count: 'abc', windowSec: 99999, action: 'bad' },
    caps: { percent: 10, minLength: 9999, action: 'ban' },
    emoji: { maxCount: 0, action: 'kick' },
    forwards: { enabled: 'true', action: 'mute', blockChannelSenders: 'off' },
    spamDb: { cas: 'off', lols: 0, onJoin: 'off', inSandbox: 0, action: 'kick', cacheMinutes: 100 },
    sandbox: { messagesToTrust: 100, maxMessageLength: 1, blockTelegramLinks: 0, blockLinksMentions: 0, blockForwards: 0, blockMedia: 0, checkBio: 0, action: 'warn' },
    captcha: { mode: 'emoji', timeoutSec: 10, failAction: 'none' },
    welcome: { enabled: 0, text: 123 },
    warnings: { max: 99, action: 'ban', muteMinutes: 0, expireDays: 999 },
    rules: { text: null },
  };
  const s = sanitizeSettings(raw);
  check('boolean coercion',
    s.enabled === false && s.exemptAdmins === true && s.deleteSpam === false && s.silentMode === true &&
      s.links.enabled === true && s.links.blockUsernames === true && s.links.blockInvites === false && s.links.allowEmails === false &&
      s.forwards.enabled === true && s.forwards.blockChannelSenders === false && s.spamDb.cas === false && s.spamDb.lols === false &&
      s.spamDb.onJoin === false && s.spamDb.inSandbox === false && s.sandbox.blockTelegramLinks === false &&
      s.sandbox.blockLinksMentions === false && s.sandbox.blockForwards === false && s.sandbox.blockMedia === false &&
      s.sandbox.checkBio === false && s.welcome.enabled === false, JSON.stringify(s.enabled));
  check('logChannelId trim and slice', s.logChannelId.length === 100 && s.logChannelId === 'x'.repeat(100) &&
    sanitizeSettings({ language: 'en', logChannelId: '  abc  ' }).logChannelId === 'abc');
  check('trustedUsers ids only', JSON.stringify(s.trustedUsers) === JSON.stringify(['123', '456', '-7']), JSON.stringify(s.trustedUsers));
  check('links domains normalized', JSON.stringify(s.links.allowDomains) === JSON.stringify(['example.com', 'foo.org']), JSON.stringify(s.links.allowDomains));
  check('links numeric/action', s.links.action === 'mute' && s.links.muteMinutes === 15);
  check('stopWords words dedupe and clamps', JSON.stringify(s.stopWords.words) === JSON.stringify(['казино', 'спам']) &&
    s.stopWords.action === 'kick' && s.stopWords.muteMinutes === 1 && s.stopWords.matchSubstring === false && s.stopWords.useRegex === true, JSON.stringify(s.stopWords));
  check('flood clamps and fallback', s.flood.count === 100 && s.flood.windowSec === 1 && s.flood.action === 'warn' && s.flood.muteMinutes === 10);
  check('duplicates clamps and fallback action', s.duplicates.count === 3 && s.duplicates.windowSec === 3600 && s.duplicates.action === 'mute');
  check('caps/emoji clamps', s.caps.percent === 50 && s.caps.minLength === 200 && s.caps.action === 'ban' && s.emoji.maxCount === 1 && s.emoji.action === 'kick');
  check('spamDb clamps', s.spamDb.action === 'kick' && s.spamDb.cacheMinutes === 60);
  check('sandbox clamps', s.sandbox.messagesToTrust === 50 && s.sandbox.maxMessageLength === 50 && s.sandbox.action === 'warn');
  check('captcha clamps and picks', s.captcha.mode === 'emoji' && s.captcha.timeoutSec === 35 && s.captcha.failAction === 'none');
  check('welcome fallback text for locale and warnings clamps',
    s.welcome.text === t('en', 'content.welcome.default') && s.warnings.max === 20 && s.warnings.action === 'ban' &&
      s.warnings.muteMinutes === 1 && s.warnings.expireDays === 365 && s.rules.text === t('en', 'content.rules.default'), JSON.stringify(s.welcome));
});

test('Valibot schema direct parse and merge/templates branches', () => {
  const schema = createSettingsSchema('ru');
  const parsed = v.parse(schema, {});
  check('direct schema parse ru defaults', parsed.language === 'ru' && parsed.welcome.text === t('ru', 'content.welcome.default'));
  check('schema parse throws on impossible? no — always coerces', v.safeParse(schema, undefined).success === true);

  const base = sanitizeSettings({ language: 'en' });
  check('mergeSettings: non-object patch returns base copy', mergeSettings(base, null).links.enabled === base.links.enabled &&
    mergeSettings(base, 'x').language === base.language);
  const merged = mergeSettings(base, { enabled: false, links: { enabled: false, action: 'mute' }, language: 'es' });
  check('mergeSettings: scalar, section, language switch and default templates swap',
    merged.enabled === false && merged.links.enabled === false && merged.links.action === 'mute' &&
      merged.language === 'es' && merged.welcome.text === t('es', 'content.welcome.default'), JSON.stringify(merged.links));

  const custom = sanitizeSettings({ language: 'en', welcome: { text: 'Custom hi' }, rules: { text: 'Custom rules' } });
  const customMerged = mergeSettings(custom, { language: 'ru', enabled: true });
  check('mergeSettings: custom templates preserved', customMerged.welcome.text === 'Custom hi' && customMerged.rules.text === 'Custom rules');
  const sameLang = mergeSettings({ ...base, language: 'en' }, { language: 'en', silentMode: true });
  check('mergeSettings: same language skips template swap', sameLang.language === 'en' && sameLang.silentMode === true);

  check('templates helpers', isDefaultTemplate('welcome', t('ru', 'content.welcome.default')) &&
    !isDefaultTemplate('welcome', 'custom') && !isDefaultTemplate('nope', 'x') &&
    localizedTemplate('welcome', 'es') === t('es', 'content.welcome.default') &&
    swapDefaultTemplates(null, 'ru') === null);
  check('normalize helpers edge cases', normalizeDomain('http://WWW.Example.com:8080/a?b') === 'example.com' &&
    normalizeDomain('localhost') === '' && normalizeDomain('') === '' &&
    JSON.stringify(normalizeIdList('1, x, -2, 1')) === JSON.stringify(['1', '-2']));
});

test('settings schema: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL SETTINGS SCHEMA TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
