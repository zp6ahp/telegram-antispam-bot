import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example';
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const { handleChannelSender } = await import(lib('bot/messages/channel-sender.js'));
const { cleanupExpiredCaptchasIfNeeded } = await import(lib('captcha/lazy-cleanup.js'));
const { isDefaultTemplate, localizedTemplate, swapDefaultTemplates } = await import(lib('settings/templates.js'));
const { normalizeDomain, normalizeIdList } = await import(lib('settings/normalize.js'));
const { t } = await import(lib('i18n/index.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('channel-sender branches: no sender, anonymous admin, disabled, title/username and ban failure', async () => {
  let banOk = true;
  const calls = [];
  const api = {
    deleteMessage: async (...args) => { calls.push(['deleteMessage', ...args]); return true; },
    banChatSenderChat: async (...args) => {
      calls.push(['banChatSenderChat', ...args]);
      if (!banOk) throw new Error('ban sender failed');
      return true;
    },
    sendMessage: async () => ({ message_id: 1 }),
  };
  const base = sanitizeSettings({ enabled: true, forwards: { enabled: true, blockChannelSenders: true } });

  check('channel-sender: no sender -> false', (await handleChannelSender({ api, chat: { id: -9950 }, chatId: -9950, settings: base, msg: {} })) === false);
  calls.length = 0;
  check('channel-sender: anonymous admin -> true, no API', (await handleChannelSender({
    api, chat: { id: -9950, title: 'Chat' }, chatId: -9950, settings: base,
    msg: { sender_chat: { id: -9950 }, message_id: 1 },
  })) === true && calls.length === 0);

  const disabledSettings = sanitizeSettings({ enabled: true, forwards: { enabled: true, blockChannelSenders: false } });
  calls.length = 0;
  check('channel-sender: blockChannelSenders=false -> true, no API', (await handleChannelSender({
    api, chat: { id: -9950, title: 'Chat' }, chatId: -9950, settings: disabledSettings,
    msg: { sender_chat: { id: -8888 }, message_id: 2 },
  })) === true && calls.length === 0);

  // Успешный бан: sender.title задан -> reasonWithTitle, userName = title.
  calls.length = 0;
  await handleChannelSender({
    api, chat: { id: -9951, title: 'Chan Chat' }, chatId: -9951, settings: base,
    msg: { sender_chat: { id: -8889, title: 'Spam Channel' }, message_id: 3 },
  });
  const log1 = (await chatdata.getLogs(-9951))[0];
  check(
    'channel-sender: ban success logs title reason',
    calls.some((c) => c[0] === 'banChatSenderChat' && c[1] === -9951 && c[2] === -8889) &&
      log1?.type === 'ban' && log1?.userName === 'Spam Channel' && log1?.reason?.includes('Spam Channel'),
    JSON.stringify({ calls, log1 })
  );

  // Ошибка бана + username без title -> error в логе, fallback reason.
  banOk = false;
  calls.length = 0;
  await handleChannelSender({
    api, chat: { id: -9952, title: 'Chan Chat 2' }, chatId: -9952, settings: base,
    msg: { sender_chat: { id: -8890, username: 'spam_chan' }, message_id: 4 },
  });
  banOk = true;
  const log2 = (await chatdata.getLogs(-9952))[0];
  check(
    'channel-sender: ban failure logs error and username fallback',
    /ban sender failed/.test(log2?.error || '') && log2?.userName === 'spam_chan' && log2?.reason === t('ru', 'bot.channel.reason'),
    JSON.stringify(log2)
  );

  // Ни title, ни username -> placeholderChannel.
  await handleChannelSender({
    api, chat: { id: -9953, title: 'Chan Chat 3' }, chatId: -9953, settings: base,
    msg: { sender_chat: { id: -8891 }, message_id: 5 },
  });
  const log3 = (await chatdata.getLogs(-9953))[0];
  check('channel-sender: missing title/username uses placeholder', log3?.userName === t('ru', 'common.placeholderChannel'), JSON.stringify(log3));
});

test('lazy-cleanup branches: no chat, cache skip, non-expired next-calc and expired settings variants', async () => {
  check('lazy-cleanup: no chat -> 0', (await cleanupExpiredCaptchasIfNeeded({ chat: null })) === 0);

  const chatId = -9951;
  await store.setJSON(`captchas:${chatId}`, {
    1: { exp: Date.now() + 30000, retryAfter: Date.now() + 10000 },
    2: { exp: Date.now() - 1000, retryAfter: Date.now() + 60000 },
  });
  const captured = [];
  const processExpired = async (args) => { captured.push(args); return 7; };
  const fakeApi = { id: 'fake-api' };
  const first = await cleanupExpiredCaptchasIfNeeded({ chat: { id: chatId, title: 'C' }, api: fakeApi, processExpired });
  const second = await cleanupExpiredCaptchasIfNeeded({ chat: { id: chatId, title: 'C' }, api: fakeApi, processExpired });
  check('lazy-cleanup: non-expired records skipped and cached', first === 0 && second === 0 && captured.length === 0, JSON.stringify({ first, second, captured }));

  // Просроченные записи + настройки выключены -> failAction='none', processExpired вызывается с api.
  const chatDisabled = -9952;
  await store.setJSON(`captchas:${chatDisabled}`, { 5: { exp: Date.now() - 5000, retryAfter: 0 } });
  await chatdata.saveSettings(chatDisabled, sanitizeSettings({ enabled: false }));
  const r1 = await cleanupExpiredCaptchasIfNeeded({ chat: { id: chatDisabled, title: 'Disabled' }, api: fakeApi, processExpired });
  check(
    'lazy-cleanup: expired with disabled settings forces failAction none',
    r1 === 7 && captured.at(-1)?.settings?.captcha?.failAction === 'none' &&
      captured.at(-1)?.api === fakeApi && captured.at(-1)?.chatId === chatDisabled,
    JSON.stringify({ r1, last: captured.at(-1) })
  );

  // Просроченные записи + captcha enabled -> настройки без подмены.
  const chatEnabled = -9953;
  const enabledSettings = sanitizeSettings({ enabled: true, captcha: { enabled: true, failAction: 'kick' } });
  await chatdata.saveSettings(chatEnabled, enabledSettings);
  await store.setJSON(`captchas:${chatEnabled}`, { 6: { exp: Date.now() - 5000, retryAfter: 0 } });
  const r2 = await cleanupExpiredCaptchasIfNeeded({ chat: { id: chatEnabled, title: 'Enabled' }, api: fakeApi, processExpired });
  check(
    'lazy-cleanup: expired with enabled captcha keeps original failAction',
    r2 === 7 && captured.at(-1)?.settings?.captcha?.failAction === 'kick',
    JSON.stringify(captured.at(-1))
  );
});

test('templates and settings normalize branches', () => {
  check('templates: unknown kind -> false', isDefaultTemplate('unknown', 'x') === false);
  check('templates: unknown localized key is safe', typeof localizedTemplate('unknown', 'en') === 'string');
  check('templates: null settings pass through', swapDefaultTemplates(null, 'ru') === null);

  const enWelcome = t('en', 'content.welcome.default');
  const enRules = t('en', 'content.rules.default');
  const swapped = swapDefaultTemplates({ welcome: { text: enWelcome }, rules: { text: 'Custom rules' } }, 'ru');
  check(
    'templates: default welcome swapped, custom rules preserved',
    swapped.welcome.text === t('ru', 'content.welcome.default') && swapped.rules.text === 'Custom rules',
    JSON.stringify(swapped)
  );
  const swappedRules = swapDefaultTemplates({ welcome: { text: 'Custom hi' }, rules: { text: enRules } }, 'es');
  check(
    'templates: default rules swapped, custom welcome preserved',
    swappedRules.rules.text === t('es', 'content.rules.default') && swappedRules.welcome.text === 'Custom hi',
    JSON.stringify(swappedRules)
  );
  const untouched = swapDefaultTemplates({ welcome: { text: '' }, rules: { text: '' } }, 'ru');
  check('templates: empty templates untouched', untouched.welcome.text === '' && untouched.rules.text === '', JSON.stringify(untouched));

  check(
    'normalizeDomain: strips scheme/www/port/path and rejects invalid',
    normalizeDomain('https://www.Example.com:8080/path?x=1') === 'example.com' &&
      normalizeDomain('*.Sub.Example.com') === 'sub.example.com' &&
      normalizeDomain('localhost') === '' &&
      normalizeDomain('') === ''
  );
  check(
    'normalizeIdList: filters non-numeric values and keeps negative ids',
    JSON.stringify(normalizeIdList(['123', 'abc', '-45', 'x1'])) === JSON.stringify(['123', '-45', '1']) &&
      JSON.stringify(normalizeIdList('10, 20;bad')) === JSON.stringify(['10', '20'])
  );
});

test('misc branches: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL MISC BRANCH TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
