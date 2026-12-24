import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame;

const React = (await import('react')).default;
const { render, screen, fireEvent, waitFor, cleanup, act } = await import('@testing-library/react');

const i18n = await import('../lib/i18n/index.js');
const { t, normalizeLocale, resolveLocale, resolveTelegramLocale, resolveRequestLocale, hasMessage, messageKeys, DEFAULT_LOCALE } = i18n;
const common = (await import('../lib/i18n/messages/common.js')).default;
const panel = (await import('../lib/i18n/messages/panel.js')).default;
const botMessages = (await import('../lib/i18n/messages/bot.js')).default;
const apiMessages = (await import('../lib/i18n/messages/api.js')).default;
const { DEFAULT_SETTINGS } = await import('../lib/settings/constants.js');
const { sanitizeSettings } = await import('../lib/settings/sanitize-settings.js');
const { mergeSettings } = await import('../lib/settings/merge.js');
const { isDefaultTemplate, swapDefaultTemplates } = await import('../lib/settings/templates.js');
const { analyzeStopWords } = await import('../lib/moderation/text/stopwords.js');
const { analyzeCaps, analyzeEmoji } = await import('../lib/moderation/text/content.js');
const { analyzeLinks } = await import('../lib/moderation/text/links.js');
const { analyzeSandboxMessage, isTelegramChatLink } = await import('../lib/sandbox/analyze-message.js');
const { analyzeBio } = await import('../lib/sandbox/analyze-bio.js');
const { buildWarnNotice, warnUser } = await import('../lib/moderation/warnings.js');
const { buildPunishmentNotice } = await import('../lib/moderation/violation-notice.js');
const { formatDuration, formatDateTime, fullName, mention } = await import('../lib/format.js');
const { filterLabel, logLabel, FILTER_LABELS, LOG_LABELS } = await import('../lib/labels.js');
const { normalizeAdInput } = await import('../lib/ads/validation.js');
const { buildSystemPatch } = await import('../lib/system-service/patch.js');
const { parseAdminIdsInput } = await import('../lib/config/validation.js');
const { validateSetupInput } = await import('../lib/setup/validation.js');
const { validateSetupForm } = await import('../components/setup/setupValidation.js');
const adsFormat = await import('../components/ads/adsFormat.js');
const formatText = await import('../components/ads/formatText.js');
const systemShared = await import('../components/system/shared.js');
const I18nProvider = (await import('../components/i18n/I18nProvider.js')).default;
const { useI18n } = await import('../components/i18n/I18nProvider.js');
const LanguageSwitcher = (await import('../components/i18n/LanguageSwitcher.js')).default;
const LoginScreen = (await import('../components/LoginScreen.js')).default;
const LogsTab = (await import('../components/LogsTab.js')).default;
const { initOnce, resetInitOnce } = await import('../components/admin/initOnce.js');

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const placeholders = (text) =>
  [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('i18n dictionaries, locale resolution, settings, bot and API messages', async () => {
  // --- словари: полнота, плейсхолдеры, статические ключи в коде ---
  const modules = [common, panel, botMessages, apiMessages];
  const all = Object.assign({}, ...modules);
  const keys = Object.keys(all);
  check('i18n: dictionaries have many keys', keys.length > 500, String(keys.length));
  let badEntry = '';
  for (const key of keys) {
    const entry = all[key];
    for (const loc of ['en', 'ru', 'es']) {
      if (!entry[loc] || typeof entry[loc] !== 'string') badEntry = `${key}:${loc}`;
    }
    if (placeholders(entry.en) !== placeholders(entry.ru)) badEntry = `${key}:ru-placeholders`;
    if (placeholders(entry.en) !== placeholders(entry.es)) badEntry = `${key}:es-placeholders`;
  }
  check('i18n: every key has en/ru/es and matching placeholders', badEntry === '', badEntry);
  check('i18n: messageKeys matches module keys', messageKeys().length === keys.length && hasMessage('common.save') && !hasMessage('nope.missing'));

  const usedKeys = new Set();
  const missingKeys = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!['node_modules', '.next', '.git'].includes(entry.name)) walk(p);
      } else if (/\.(js|mjs)$/.test(entry.name)) {
        const src = fs.readFileSync(p, 'utf8');
        const re = /\b(?:t|translate|tr)\(\s*(?:[^,()]+,\s*)?['"]([a-zA-Z0-9_.-]+)['"]/g;
        let m;
        while ((m = re.exec(src))) {
          if (!/^[a-z]+\./.test(m[1])) continue;
          usedKeys.add(m[1]);
          if (!hasMessage(m[1])) {
            if (!missingKeys.has(m[1])) missingKeys.set(m[1], new Set());
            missingKeys.get(m[1]).add(path.relative(ROOT_DIR, p));
          }
        }
      }
    }
  };
  for (const d of ['app', 'components', 'lib']) walk(path.join(ROOT_DIR, d));
  check(
    'i18n: all statically referenced keys exist',
    missingKeys.size === 0,
    [...missingKeys.entries()].map(([k, files]) => `${k} (${[...files].join(',')})`).join('; ')
  );
  check('i18n: many keys are referenced', usedKeys.size > 200, String(usedKeys.size));

  const dynamicKeysOk =
    Object.keys(FILTER_LABELS).every((k) => hasMessage(`filter.${k}`)) &&
    Object.keys(LOG_LABELS).every((k) => hasMessage(`log.${k}`)) &&
    ['once', 'daily', 'weekly', 'interval'].every((k) => hasMessage(`ads.schedule.${k}`)) &&
    ['button', 'emoji'].every((k) => hasMessage(`captchaMode.${k}`)) &&
    ['ban', 'kick', 'none'].every((k) => hasMessage(`captchaFail.${k}`)) &&
    ['ban', 'kick'].every((k) => hasMessage(`spamDbAction.${k}`)) &&
    ['help', 'rules', 'report', 'warns', 'id', 'settings', 'admin'].every((k) => hasMessage(`bot.command.${k}`));
  check('i18n: dynamic key prefixes exist', dynamicKeysOk);

  // --- t / resolve ---
  check(
    't: translates common keys to en/ru/es',
    t('en', 'common.save') === 'Save' && t('ru', 'common.save') === 'Сохранить' && t('es', 'common.save') === 'Guardar'
  );
  check('t: interpolates variables', t('en', 'logs.filter', { name: 'Links' }) === 'Filter: Links' && t('es', 'logs.filter', { name: 'Enlaces' }) === 'Filtro: Enlaces');
  check('t: saved button labels en/ru/es', t('en', 'topbar.saved') === 'Saved ✓' && t('ru', 'topbar.saved') === 'Сохранено ✓' && t('es', 'topbar.saved') === 'Guardado ✓' && !hasMessage('topbar.unsaved'));
  check('t: unknown key falls back to key', t('en', 'unknown.key') === 'unknown.key');
  check('normalizeLocale: variants', normalizeLocale('ru-RU') === 'ru' && normalizeLocale('es_MX') === 'es' && normalizeLocale('EN-us') === 'en' && normalizeLocale('de') === '');
  check('resolveLocale: known and fallback', resolveLocale('es') === 'es' && resolveLocale('de') === DEFAULT_LOCALE && resolveLocale('') === DEFAULT_LOCALE);
  check(
    'resolveTelegramLocale: language_code',
    resolveTelegramLocale('ru') === 'ru' && resolveTelegramLocale('es-ES') === 'es' && resolveTelegramLocale('en') === 'en' && resolveTelegramLocale('de') === DEFAULT_LOCALE
  );

  const reqWith = (headers = {}, cookie) => ({
    headers: { get: (name) => headers[name.toLowerCase()] || '' },
    cookies: cookie ? { get: (name) => (name === 'asb_locale' ? { value: cookie } : undefined) } : undefined,
  });
  check('resolveRequestLocale: NextRequest cookie wins', resolveRequestLocale(reqWith({ 'accept-language': 'ru' }, 'es')) === 'es');
  check('resolveRequestLocale: x-asb-locale header', resolveRequestLocale(reqWith({ 'x-asb-locale': 'en', 'accept-language': 'ru' })) === 'en');
  check('resolveRequestLocale: cookie header parsed', resolveRequestLocale(reqWith({ cookie: 'a=1; asb_locale=es; b=2' })) === 'es');
  check('resolveRequestLocale: accept-language list', resolveRequestLocale(reqWith({ 'accept-language': 'de-DE,es;q=0.8,ru;q=0.5' })) === 'es');
  check('resolveRequestLocale: default fallback', resolveRequestLocale(reqWith({ 'accept-language': 'de-DE' })) === DEFAULT_LOCALE);
  check('resolveRequestLocale: broken req is safe', resolveRequestLocale(null) === DEFAULT_LOCALE);

  // --- язык по умолчанию в production: проверяем в отдельном процессе без тестового env ---
  const env = { ...process.env };
  delete env.ASB_DEFAULT_LOCALE;
  const probe = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "const i=await import('./lib/i18n/index.js'); const s=await import('./lib/settings.js'); const st=await import('./lib/settings-store.js'); const {setJSON}=await import('./lib/store.js'); console.log(JSON.stringify({def:i.DEFAULT_LOCALE,de:i.resolveLocale('de'),legacy:s.sanitizeSettings({enabled:true}).language,empty:s.sanitizeSettings({}).language,welcome:s.sanitizeSettings({}).welcome.text,rules:s.sanitizeSettings({}).rules.text,defaultLang:s.DEFAULT_SETTINGS.language}));",
    ],
    { cwd: ROOT_DIR, env, encoding: 'utf8' }
  );
  const prod = JSON.parse(probe.trim().split('\n').pop());
  check('production default: English locale', prod.def === 'en' && prod.de === 'en' && prod.defaultLang === 'en', probe);
  check('production default: new chats English, legacy settings Russian', prod.empty === 'en' && prod.legacy === 'ru' && /Welcome/.test(prod.welcome) && /No spam/.test(prod.rules), JSON.stringify(prod));

  // --- настройки чата, миграция и шаблоны ---
  check('settings: DEFAULT_SETTINGS.language is en', DEFAULT_SETTINGS.language === 'en');
  const legacy = sanitizeSettings({ enabled: true, welcome: { enabled: true } });
  check('settings: old settings without language become ru', legacy.language === 'ru' && /Добро пожаловать/.test(legacy.welcome.text) && /Без спама/.test(legacy.rules.text));
  const esSettings = sanitizeSettings({ language: 'es' });
  check('settings: language es selects Spanish default templates', esSettings.language === 'es' && /Bienvenido/.test(esSettings.welcome.text) && /Sin spam/.test(esSettings.rules.text));
  const enSettings = sanitizeSettings({ language: 'en' });
  check('settings: language en selects English default templates', enSettings.language === 'en' && /Welcome/.test(enSettings.welcome.text) && /No spam/.test(enSettings.rules.text));
  const stopWordsBefore = [...enSettings.stopWords.words].join('|');
  const switched = mergeSettings(enSettings, { language: 'es' });
  check('settings: merge language swaps default templates', switched.language === 'es' && /Bienvenido/.test(switched.welcome.text) && /Sin spam/.test(switched.rules.text));
  check('settings: stop words stay shared on language change', switched.stopWords.words.join('|') === stopWordsBefore);
  const custom = sanitizeSettings({ language: 'ru', welcome: { text: 'Custom {name}' }, rules: { text: 'Custom rules' } });
  const customSwitched = mergeSettings(custom, { language: 'en' });
  check('settings: custom rules/welcome are not overwritten', customSwitched.language === 'en' && customSwitched.welcome.text === 'Custom {name}' && customSwitched.rules.text === 'Custom rules');
  const legacyMerge = mergeSettings(sanitizeSettings({ enabled: true }), { language: 'en' });
  check('settings: legacy chat can switch to English with templates', legacyMerge.language === 'en' && /Welcome/.test(legacyMerge.welcome.text));
  check(
    'templates: helpers detect defaults and swap drafts',
    isDefaultTemplate('welcome', t('en', 'content.welcome.default')) &&
      !isDefaultTemplate('welcome', 'My custom') &&
      /Bienvenido/.test(swapDefaultTemplates(enSettings, 'es').welcome.text)
  );

  // --- getSettings: старый чат без настроек -> ru, новый чат (production) -> en ---
  const oldChatId = '-100777001';
  const newChatId = '-100777002';
  await (await import('../lib/store.js')).setJSON(`chat:info:${oldChatId}`, { id: -100777001, title: 'Old', addedAt: Date.UTC(2025, 0, 1) });
  await (await import('../lib/store.js')).setJSON(`chat:info:${newChatId}`, { id: -100777002, title: 'New', addedAt: Date.UTC(2027, 0, 1) });
  const { getSettings, saveSettings } = await import('../lib/settings-store.js');
  check('store: old chat without saved settings reads as ru', (await getSettings(oldChatId)).language === 'ru');
  const savedNew = await saveSettings(newChatId, { enabled: true });
  check('store: saving new chat keeps its language', ['ru', 'en'].includes(savedNew.language) && savedNew.enabled === true);

  // --- чистые функции бота: причины и уведомления на трёх языках ---
  const stopCfg = { words: ['casino'], matchSubstring: true };
  check(
    'bot reasons: stop word en/ru/es',
    analyzeStopWords('CASINO', stopCfg, 'en').reason === 'Stop word: «casino»' &&
      analyzeStopWords('CASINO', stopCfg, 'ru').reason === 'Стоп-слово: «casino»' &&
      analyzeStopWords('CASINO', stopCfg, 'es').reason === 'Palabra prohibida: «casino»'
  );
  check(
    'bot reasons: caps/emoji/links localized',
    /Too many uppercase/.test(analyzeCaps('HELLO WORLD', { percent: 50, minLength: 4 }, 'en').reason) &&
      /Demasiadas letras mayúsculas/.test(analyzeCaps('HOLA MUNDO', { percent: 50, minLength: 4 }, 'es').reason) &&
      /Слишком много заглавных/.test(analyzeCaps('ПРИВЕТ МИР', { percent: 50, minLength: 4 }, 'ru').reason) &&
      /Demasiados emojis/.test(analyzeEmoji('😀😀😀', { maxCount: 2 }, 'es').reason) &&
      /Enlace prohibido/.test(analyzeLinks('https://evil.example', { allowEmails: true, blockInvites: false, allowDomains: [], blockUsernames: false }, 'es').reason) &&
      /Forbidden link/.test(analyzeLinks('https://evil.example', { allowEmails: true, blockInvites: false, allowDomains: [], blockUsernames: false }, 'en').reason)
  );
  const sandboxCfg = { sandbox: { blockForwards: true, blockTelegramLinks: true, blockLinksMentions: true, blockForwards: true, blockMedia: true, maxMessageLength: 10 }, stopWords: { enabled: true, words: ['casino'], matchSubstring: true } };
  check(
    'bot reasons: sandbox en/es',
    /Forbidden for a newbie: link/.test(analyzeSandboxMessage({ text: 't.me/other' }, sandboxCfg, 'en').reason) &&
      /Prohibido para un nuevo usuario: enlace/.test(analyzeSandboxMessage({ text: 't.me/other' }, sandboxCfg, 'es').reason) &&
      /Forbidden for a newbie: photo/.test(analyzeSandboxMessage({ photo: [{}] }, sandboxCfg, 'en').reason) &&
      /demasiado largo/i.test(analyzeSandboxMessage({ text: 'x'.repeat(20) }, { ...sandboxCfg, sandbox: { ...sandboxCfg.sandbox, blockTelegramLinks: false, blockLinksMentions: false, blockMedia: false } }, 'es').reason) &&
      /suspicious|Suspicious/i.test(analyzeBio('visit t.me/x casino', sandboxCfg, 'en').reason) &&
      /sospechoso/i.test(analyzeBio('visit t.me/x casino', sandboxCfg, 'es').reason) &&
      isTelegramChatLink('tg://resolve?domain=test')
  );

  const warnUserObj = { id: 42, first_name: 'Alex' };
  const warnData = { count: 1, max: 3, punished: false };
  check(
    'bot notices: warnings en/ru/es',
    /warning 1\/3/.test(buildWarnNotice(warnUserObj, 'spam', warnData, 'en')) &&
      /предупреждение 1\/3/.test(buildWarnNotice(warnUserObj, 'spam', warnData, 'ru')) &&
      /advertencia 1\/3/.test(buildWarnNotice(warnUserObj, 'spam', warnData, 'es')) &&
      /punishment was not applied/.test(buildWarnNotice(warnUserObj, 'spam', { ...warnData, punished: true, error: 'no rights', punishment: 'mute', muteMinutes: 5 }, 'en')) &&
      /muted for 5 min/.test(buildWarnNotice(warnUserObj, 'spam', { ...warnData, punished: true, punishment: 'mute', muteMinutes: 5 }, 'en')) &&
      /expulsado\/a/.test(buildWarnNotice(warnUserObj, 'spam', { ...warnData, punished: true, punishment: 'kick' }, 'es'))
  );
  check(
    'bot notices: punishments en/ru/es',
    /muted for 10 min/.test(buildPunishmentNotice({ action: 'mute', user: warnUserObj, reason: 'spam', minutes: 10, locale: 'en' })) &&
      /ha sido silenciado/.test(buildPunishmentNotice({ action: 'mute', user: warnUserObj, reason: 'spam', minutes: 10, locale: 'es' })) &&
      /исключён/.test(buildPunishmentNotice({ action: 'kick', user: warnUserObj, reason: 'spam', minutes: 10, locale: 'ru' })) &&
      /забанен/.test(buildPunishmentNotice({ action: 'ban', user: warnUserObj, reason: 'spam', minutes: 10, locale: 'ru' })) &&
      buildPunishmentNotice({ action: 'delete', user: warnUserObj, reason: 'spam', minutes: 10 }) === ''
  );
  // warnUser: дефолтная причина и хранение варнов на нужном языке
  const warnsApi = {
    restrictChatMember: async () => true,
    sendMessage: async () => ({ message_id: 1 }),
  };
  const wRes = await warnUser({
    api: warnsApi,
    chatId: -100777010,
    settings: sanitizeSettings({ language: 'en', warnings: { max: 5 } }),
    user: warnUserObj,
    reason: '',
    locale: 'en',
  });
  const storedWarns = await (await import('../lib/chatdata.js')).getWarns(-100777010, 42, 14);
  check('bot warnings: empty reason uses localized default', wRes.count === 1 && storedWarns[0].reason === 'Violation of the rules', JSON.stringify(storedWarns));

  // --- локаль контекста бота / лог-канала ---
  const { ctxLocale } = await import('../lib/bot/helpers/locale.js');
  check(
    'bot locale: private uses Telegram language_code, group uses chat settings',
    ctxLocale({ chat: { type: 'private' }, from: { language_code: 'es' } }) === 'es' &&
      ctxLocale({ chat: { type: 'private' }, from: { language_code: 'de' } }, null) === DEFAULT_LOCALE &&
      ctxLocale({ chat: { type: 'supergroup' } }, { language: 'en' }) === 'en' &&
      ctxLocale({ chat: { type: 'supergroup' } }, { language: 'es' }) === 'es'
  );
  const { logEvent } = await import('../lib/moderation/event-log.js');
  const sentMessages = [];
  const mockApi = { sendMessage: async (chatId, html, options) => { sentMessages.push({ chatId, html, options }); return {}; } };
  await logEvent({
    api: mockApi,
    chatId: -100777020,
    chatTitle: 'Test chat',
    settings: sanitizeSettings({ language: 'en', logChannelId: '-100777021' }),
    entry: { type: 'delete', userId: 7, userName: 'Alice', reason: 'Forbidden link: evil.example', filter: 'links', minutes: 5, count: 1, max: 3, by: 'boot', snippet: 'spam', error: 'oops' },
  });
  const logHtml = sentMessages[0]?.html || '';
  check(
    'log channel: English header/fields',
    sentMessages[0]?.chatId === '-100777021' &&
      /Message deleted/.test(logHtml) &&
      /Chat: Test chat/.test(logHtml) &&
      /User: /.test(logHtml) &&
      /Filter: Links/.test(logHtml) &&
      /Reason: Forbidden link/.test(logHtml) &&
      /Message: <blockquote>spam<\/blockquote>/.test(logHtml) &&
      /Duration: 5 min/.test(logHtml) &&
      /Warnings: 1\/3/.test(logHtml) &&
      /Moderator: boot/.test(logHtml) &&
      /Error: oops/.test(logHtml),
    logHtml
  );
  sentMessages.length = 0;
  await logEvent({
    api: mockApi,
    chatId: -100777020,
    chatTitle: '',
    settings: sanitizeSettings({ language: 'es', logChannelId: '-100777021' }),
    entry: { type: 'ban', userId: 7, userName: 'Alice', filter: 'spamDb', by: 'bot' },
  });
  check(
    'log channel: Spanish header/fields',
    /Baneado/.test(sentMessages[0]?.html || '') && /Filtro: Base de spam/.test(sentMessages[0]?.html || '') && /Moderador: bot/.test(sentMessages[0]?.html || ''),
    sentMessages[0]?.html || ''
  );

  // --- форматирование и подписи ---
  check(
    'format: duration locales',
    formatDuration(90000, 'en') === '1 min 30 sec' &&
      formatDuration(90000, 'ru') === '1 мин 30 сек' &&
      formatDuration(90000, 'es') === '1 min 30 s' &&
      formatDuration(0, 'es') === '0 s' &&
      /1\s*d/.test(formatDuration(90000000, 'en'))
  );
  check('format: fullName/mention locale fallback', fullName(null, 'en') === 'User' && fullName(null, 'es') === 'Usuario' && mention(null, 'ru') === 'Пользователь');
  check('format: dateTime uses locale', /2026/.test(formatDateTime(Date.UTC(2026, 5, 15, 12, 0), { year: true, locale: 'es' })));
  check(
    'labels: filter/log localized',
    filterLabel('links', 'en') === 'Links' && filterLabel('links', 'es') === 'Enlaces' && filterLabel('links', 'ru') === 'Ссылки' &&
      logLabel('ban', 'en') === 'Banned' && logLabel('ban', 'es') === 'Baneado' && logLabel('ban', 'ru') === 'Забанен' &&
      filterLabel('unknown', 'en') === 'unknown' && logLabel('unknown', 'en') === 'unknown'
  );

  // --- API-валидация и ошибки ---
  const adEs = normalizeAdInput({ text: '', schedule: { type: 'weekly', days: [] } }, 'es');
  check('api validation: ad errors localized in Spanish', !adEs.ok && adEs.errors.some((e) => /texto del mensaje/i.test(e)) && adEs.errors.some((e) => /día de la semana/i.test(e)), JSON.stringify(adEs.errors));
  const adEn = normalizeAdInput({ text: 'x', photoUrl: 'ftp://x', buttonText: 'a', buttonText2: 1, schedule: { type: 'interval', intervalHours: 500 } }, 'en');
  check('api validation: ad errors English', adEn.errors.some((e) => /photo link/.test(e)) && adEn.errors.some((e) => /button/.test(e)) && adEn.errors.some((e) => /Interval/.test(e)), JSON.stringify(adEn.errors));
  const patchEs = await buildSystemPatch({ appUrl: 'ftp://x' }, 'es');
  const patchEn = await buildSystemPatch({ newPassword: '123' }, 'en');
  const patchRu = await buildSystemPatch({ webhookSecret: 'x' }, 'ru');
  check(
    'api validation: system patch localized',
    !patchEs.ok && /URL de aplicación/.test(patchEs.error) &&
      !patchEn.ok && /at least 8/.test(patchEn.error) &&
      !patchRu.ok && /Секрет вебхука/.test(patchRu.error)
  );
  check(
    'api validation: admin IDs localized',
    !parseAdminIdsInput('abc', 'en').ok && /Numeric/.test(parseAdminIdsInput('abc', 'en').error) &&
      /numéricos/.test(parseAdminIdsInput('abc', 'es').error) &&
      /числовые/.test(parseAdminIdsInput('abc', 'ru').error) &&
      !parseAdminIdsInput('1 '.repeat(101), 'en').ok
  );
  const setupEs = await validateSetupInput(null, 'es');
  check('api validation: setup JSON error Spanish', !setupEs.ok && setupEs.error === 'Se espera JSON.');
  const setupEn = await validateSetupInput({}, 'en');
  check('api validation: setup disabled error localized', !setupEn.ok && /setup is disabled|FIRST_RUN_PASSWORD/.test(setupEn.error), setupEn.error);

  // --- setupValidation form helper ---
  check(
    'setupValidation: locale-aware messages',
    validateSetupForm({ password: 'short', confirm: 'short', setupCode: '2468', locale: 'en' }).error === 'Password must be at least 8 characters.' &&
      /no coinciden/.test(validateSetupForm({ password: 'password1', confirm: 'password2', setupCode: '2468', locale: 'es' }).error) &&
      /не настроен/.test(validateSetupForm({ password: 'password1', confirm: 'password1', setupCode: '2468', setupCodeConfigured: false, locale: 'ru' }).error) &&
      validateSetupForm({ password: 'password1', confirm: 'password1', setupCode: '2468', locale: 'es' }).ok
  );

  // --- UI helpers: adsFormat, formatText, system/shared ---
  check(
    'adsFormat: locale-aware schedule/status',
    adsFormat.describeSchedule(null, 'en') === 'Schedule not set' &&
      adsFormat.describeSchedule({ type: 'daily', time: '12:00', timezone: 'UTC' }, 'es') === 'Diario a las 12:00 (UTC)' &&
      /По дням: Пн/.test(adsFormat.describeSchedule({ type: 'weekly', days: [1], time: '10:00', timezone: 'UTC' }, 'ru')) &&
      adsFormat.adStatus({ enabled: false, schedule: { type: 'once' }, sentCount: 1 }, 'en').label === 'Sent' &&
      adsFormat.adStatus({ enabled: false, schedule: { type: 'once' }, sentCount: 1 }, 'es').label === 'Enviado' &&
      adsFormat.getWeekdays('es')[0].l === 'Lun' &&
      adsFormat.getScheduleOptions('en').length === 4
  );
  check(
    'formatText: locale-aware formats and placeholder',
    formatText.getFormats('en')[0].ph === 'bold text' &&
      formatText.getFormats('es')[0].ph === 'texto en negrita' &&
      formatText.applyFormatToValue({ value: '', start: 0, end: 0, fmt: formatText.getFormats('es')[0] }).nextValue === '<b>texto en negrita</b>' &&
      formatText.applyLinkToValue({ value: '', start: 0, end: 0, url: 'https://x', placeholder: 'enlace' }).nextValue === '<a href="https://x">enlace</a>'
  );
  check(
    'system shared: source labels/time localized',
    systemShared.sourceLabel('panel', 'en') === 'saved in panel' &&
      systemShared.sourceLabel('panel', 'es') === 'guardado en el panel' &&
      systemShared.sourceLabel('unknown', 'ru') === 'не задан' &&
      systemShared.formatAgo(1000, 'en') === 'just now' &&
      /hace 10 s/.test(systemShared.formatAgo(10000, 'es')) &&
      /2 min ago/.test(systemShared.formatAgo(120000, 'en')) &&
      /1 h 0 min ago/.test(systemShared.formatAgo(3600000, 'en'))
  );

  // --- initOnce(t): ошибка сети локализована переданным t ---
  resetInitOnce();
  const origFetch2 = globalThis.fetch;
  const origTelegram = window.Telegram;
  try {
    window.Telegram = { WebApp: { initData: 'q=1', ready: () => {}, expand: () => {} } };
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    const resEs = await initOnce((key) => t('es', key));
    check('initOnce: localized network error', /Error de red/.test(resEs.authError), resEs.authError);
  } finally {
    globalThis.fetch = origFetch2;
    window.Telegram = origTelegram;
    resetInitOnce();
  }

  // --- React: провайдер, переключатель, английский/испанский рендер ---
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';

  let html = render(
    React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LoginScreen, { notice: '', onLoggedIn: () => {} }))
  );
  check(
    'UI en: LoginScreen shows English',
    html.container.innerHTML.includes('Administrator password') &&
      html.container.innerHTML.includes('Sign in') &&
      html.container.innerHTML.includes('Install app') &&
      !html.container.innerHTML.includes('Пароль администратора')
  );

  html = render(
    React.createElement(I18nProvider, { initialLocale: 'es' }, React.createElement(LoginScreen, { notice: '', onLoggedIn: () => {} }))
  );
  check('UI es: LoginScreen shows Spanish', html.container.innerHTML.includes('Contraseña del administrador') && html.container.innerHTML.includes('Entrar'));

  cleanup();
  const logsProps = {
    logs: [{ t: Date.UTC(2026, 0, 1, 10, 0), type: 'delete', userName: 'Alice', userId: 7, reason: 'spam', filter: 'links', minutes: 5, count: 1, max: 3, by: 'bot', error: 'oops' }],
    onRefresh: () => {},
    loading: false,
  };
  html = render(
    React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LogsTab, logsProps))
  );
  check(
    'UI en: LogsTab localized labels/meta',
    html.container.innerHTML.includes('Action log') &&
      html.container.innerHTML.includes('Message deleted') &&
      html.container.innerHTML.includes('Filter: Links') &&
      html.container.innerHTML.includes('Mute: 5 min') &&
      html.container.innerHTML.includes('Warnings: 1/3') &&
      html.container.innerHTML.includes('Moderator: bot')
  );

  // компактный переключатель языка: кнопка с кратким кодом + выпадающий список
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  function LocaleProbe() {
    const { locale, t: tt } = useI18n();
    return React.createElement('div', null,
      React.createElement(LanguageSwitcher),
      React.createElement('span', { 'data-testid': 'locale' }, locale),
      React.createElement('span', { 'data-testid': 'save' }, tt('common.save'))
    );
  }
  html = render(React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LocaleProbe)));
  const trigger = screen.getByRole('button', { name: /Select interface language/ });
  check(
    'LanguageSwitcher: compact trigger with short code, menu closed initially',
    trigger.textContent.includes('EN') &&
      trigger.getAttribute('aria-haspopup') === 'listbox' &&
      trigger.getAttribute('aria-expanded') === 'false' &&
      !screen.queryByRole('listbox') &&
      !screen.queryByRole('option')
  );
  fireEvent.click(trigger);
  const listbox = screen.getByRole('listbox');
  const options = screen.getAllByRole('option');
  check(
    'LanguageSwitcher: opens dropdown list with three options under trigger',
    Boolean(listbox) &&
      options.length === 3 &&
      options.map((o) => o.querySelector('.lang-option-name').textContent).join('|') === 'EN|ES|RU' &&
      options[0].getAttribute('aria-selected') === 'true' &&
      options[1].getAttribute('aria-label') === 'Español' &&
      options[2].getAttribute('aria-label') === 'Русский' &&
      trigger.getAttribute('aria-expanded') === 'true'
  );
  fireEvent.click(options[1]); // Español (EN, ES, RU)
  await act(async () => {});
  check(
    'I18nProvider: switching locale persists cookie/localStorage and re-renders',
    screen.getByTestId('save').textContent === 'Guardar' &&
      screen.getByTestId('locale').textContent === 'es' &&
      screen.getByRole('button', { name: /Elegir idioma de la interfaz/ }).textContent.includes('ES') &&
      window.localStorage.getItem('asb_locale') === 'es' &&
      document.cookie.includes('asb_locale=es') &&
      document.documentElement.lang === 'es' &&
      !screen.queryByRole('listbox'),
    JSON.stringify({ save: screen.getByTestId('save').textContent, ls: window.localStorage.getItem('asb_locale'), cookie: document.cookie, lang: document.documentElement.lang })
  );
  // переключение обратно на English и закрытие по Escape/клику снаружи
  fireEvent.click(screen.getByRole('button', { name: /Elegir idioma de la interfaz/ }));
  fireEvent.click(screen.getByRole('option', { name: 'English' }));
  fireEvent.click(screen.getByRole('button', { name: /Select interface language/ }));
  check('LanguageSwitcher: menu opens again', Boolean(screen.queryByRole('listbox')));
  fireEvent.keyDown(document, { key: 'Escape' });
  check('LanguageSwitcher: Escape closes menu', !screen.queryByRole('listbox'));
  fireEvent.click(screen.getByRole('button', { name: /Select interface language/ }));
  fireEvent.mouseDown(document.body);
  check('LanguageSwitcher: outside click closes menu', !screen.queryByRole('listbox'));
  check(
    'LanguageSwitcher: switching back to English works',
    screen.getByTestId('save').textContent === 'Save' && screen.getByTestId('locale').textContent === 'en'
  );

  // локаль из localStorage читается эффектом при монтировании (без initialLocale)
  cleanup();
  window.localStorage.setItem('asb_locale', 'es');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  html = render(React.createElement(I18nProvider, null, React.createElement(LocaleProbe)));
  await waitFor(() => assert.equal(screen.getByTestId('locale').textContent, 'es'));
  check('I18nProvider: reads localStorage locale', screen.getByTestId('save').textContent === 'Guardar');

  // локаль из cookie, если localStorage пуст
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=ru; path=/';
  html = render(React.createElement(I18nProvider, null, React.createElement(LocaleProbe)));
  await waitFor(() => assert.equal(screen.getByTestId('locale').textContent, 'ru'));
  check('I18nProvider: reads cookie locale', screen.getByTestId('save').textContent === 'Сохранить');

  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  // невалидная локаль игнорируется
  function BadLocale() {
    const { locale, setLocale, t: tt } = useI18n();
    return React.createElement('div', null,
      React.createElement('button', { onClick: () => setLocale('de') }, 'bad'),
      React.createElement('span', { 'data-testid': 'bad-locale' }, locale),
      React.createElement('span', null, tt('common.save'))
    );
  }
  html = render(React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(BadLocale)));
  fireEvent.click(screen.getByText('bad'));
  check('I18nProvider: invalid locale ignored', screen.getByTestId('bad-locale').textContent === 'en');

  cleanup();
  console.log(fails ? `\n${fails} FAILED` : '\nALL I18N TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
