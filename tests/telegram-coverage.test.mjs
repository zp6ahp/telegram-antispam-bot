import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const telegramApi = await import(lib('telegram/api.js'));
const memberCache = await import(lib('telegram/member-cache.js'));
const { sendWelcome } = await import(lib('welcome.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const withApi = async (api, fn) => {
  const prevApi = globalThis.__asbApi;
  const prevToken = globalThis.__asbApiToken;
  globalThis.__asbApi = api;
  globalThis.__asbApiToken = '123:test';
  try {
    return await fn();
  } finally {
    if (prevApi === undefined) delete globalThis.__asbApi;
    else globalThis.__asbApi = prevApi;
    if (prevToken === undefined) delete globalThis.__asbApiToken;
    else globalThis.__asbApiToken = prevToken;
  }
};

test('telegram api branches: tg descriptions, sendHtml failure and sendNotice null settings', async () => {
  const desc = await telegramApi.tg(Promise.reject({ description: 'tg description' }));
  check('tg: error with description', desc.ok === false && desc.error === 'tg description', JSON.stringify(desc));

  const bare = await telegramApi.tg(Promise.reject(null));
  check('tg: non-object rejection falls back to String(error)', bare.ok === false && bare.error === 'null', JSON.stringify(bare));

  const msg = await telegramApi.tg(Promise.reject({ message: 'only message' }));
  check('tg: error with message', msg.ok === false && msg.error === 'only message', JSON.stringify(msg));

  const prevWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const failedApi = { sendMessage: async () => { throw { description: 'send failed' }; } };
    const failed = await telegramApi.sendHtml(failedApi, -1, '<b>x</b>');
    check('sendHtml: failed send logs warning and returns null', failed === null && warnings.some((w) => w.includes('send failed')), JSON.stringify(warnings));
  } finally {
    console.warn = prevWarn;
  }

  const sent = [];
  const okApi = { sendMessage: async (c, t, o) => { sent.push([c, t, o]); return { message_id: 9 }; } };
  const r1 = await telegramApi.sendNotice(okApi, -1, 'without settings', null);
  const r2 = await telegramApi.sendHtml(okApi, -1, 'plain');
  check('sendNotice: null settings sends; sendHtml success returns result', r1?.message_id === 9 && r2?.message_id === 9 && sent.length === 2, JSON.stringify(sent));

  // getApi uses cached instance and detects token change (ветки уже покрыты, проверяем повторно).
  delete globalThis.__asbApi;
  delete globalThis.__asbApiToken;
  const a1 = await telegramApi.getApi();
  const a2 = await telegramApi.getApi();
  check('getApi: same instance for same token', a1 === a2);
});

test('member-cache branches: missing status/title, participant error, preserved creator/member and fresh cache', async () => {
  // Нет status/custom_title от API -> unknown + failed, короткий TTL.
  await store.kvDel('member:-9901:1');
  await withApi({ getChatMember: async () => ({}) }, async () => {
    const res = await memberCache.getMemberCached(-9901, 1);
    const ttl = globalThis.__asbMemory.kv.get('member:-9901:1').exp - Date.now();
    check('member cache: missing status/title -> unknown with short TTL', res.status === 'unknown' && res.customTitle === '' && ttl > 0 && ttl <= 15000, JSON.stringify({ res, ttl }));
  });

  // Ошибка USER_NOT_PARTICIPANT (description) -> left, длинный TTL.
  await store.kvDel('member:-9902:2');
  await withApi({ getChatMember: async () => { throw { description: 'Bad Request: USER_NOT_PARTICIPANT' }; } }, async () => {
    const res = await memberCache.getMemberCached(-9902, 2);
    const ttl = globalThis.__asbMemory.kv.get('member:-9902:2').exp - Date.now();
    check('member cache: USER_NOT_PARTICIPANT -> left with normal TTL', res.status === 'left' && res.customTitle === '' && ttl > 4 * 60 * 1000, JSON.stringify({ res, ttl }));
  });

  // Пустая ошибка -> unknown/failed, короткий TTL.
  await store.kvDel('member:-9903:3');
  await withApi({ getChatMember: async () => { throw null; } }, async () => {
    const res = await memberCache.getMemberCached(-9903, 3);
    check('member cache: empty error -> unknown', res.status === 'unknown', JSON.stringify(res));
  });

  // Непустой custom_title сохраняется.
  await store.kvDel('member:-9904:4');
  await withApi({ getChatMember: async () => ({ status: 'administrator', custom_title: 'Moderator' }) }, async () => {
    const res = await memberCache.getMemberCached(-9904, 4);
    check('member cache: custom_title preserved', res.status === 'administrator' && res.customTitle === 'Moderator', JSON.stringify(res));
  });

  // Свежий кэш возвращается без вызова API.
  await store.setJSON('member:-9905:5', { status: 'creator', customTitle: 'Owner', freshUntil: Date.now() + 60000 });
  let apiCalls = 0;
  await withApi({ getChatMember: async () => { apiCalls++; return { status: 'member' }; } }, async () => {
    const res = await memberCache.getMemberCached(-9905, 5);
    check('member cache: fresh cache hit skips API', res.status === 'creator' && res.customTitle === 'Owner' && apiCalls === 0, JSON.stringify({ res, apiCalls }));
  });

  // Устаревший кэш creator + ошибка API -> creator сохраняется на короткий TTL.
  await store.setJSON('member:-9906:6', { status: 'creator', customTitle: 'Owner', freshUntil: Date.now() - 1000 });
  await withApi({ getChatMember: async () => { throw new Error('network down'); } }, async () => {
    const res = await memberCache.getMemberCached(-9906, 6);
    const ttl = globalThis.__asbMemory.kv.get('member:-9906:6').exp - Date.now();
    check('member cache: creator preserved on API error', res.status === 'creator' && res.customTitle === 'Owner' && ttl > 0 && ttl <= 15000, JSON.stringify({ res, ttl }));
  });

  // Устаревший кэш member + ошибка API -> не сохраняется, возвращается unknown.
  await store.setJSON('member:-9907:7', { status: 'member', customTitle: '', freshUntil: Date.now() - 1000 });
  await withApi({ getChatMember: async () => { throw new Error('network down'); } }, async () => {
    const res = await memberCache.getMemberCached(-9907, 7);
    check('member cache: non-admin cache is not preserved on error', res.status === 'unknown', JSON.stringify(res));
  });
});

test('welcome branches: disabled, empty template, placeholders, replyTo, appUrl and send failure', async () => {
  const prevAppUrl = process.env.APP_URL;
  const prevWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  process.env.APP_URL = 'https://asb.example';
  try {
    const calls = [];
    const api = { sendMessage: async (chatId, text, options) => { calls.push([chatId, text, options]); return { message_id: 77 }; } };
    const base = {
      api, chatId: -9950, chat: {}, user: { id: 1, first_name: 'Ann' }, replyTo: 0,
      settings: { locale: 'en', welcome: { enabled: false, text: 'Hi' }, rules: { text: 'R' } },
    };
    let res = await sendWelcome(base);
    check('welcome: disabled returns null without sending', res === null && calls.length === 0, JSON.stringify(res));

    res = await sendWelcome({ ...base, settings: { locale: 'en', welcome: { enabled: true, text: '   ' } } });
    check('welcome: empty template returns null without sending', res === null && calls.length === 0, JSON.stringify(res));

    res = await sendWelcome({
      ...base,
      chat: { title: 'Chat <1>' },
      replyTo: 12,
      settings: { locale: 'en', welcome: { enabled: true, text: 'Hi {name} in {chat}: {rules} {rules_url} {unknown}' }, rules: { text: 'Rule <1>' } },
    });
    check(
      'welcome: placeholders, replyTo, rules button and send result',
      res?.message_id === 77 && calls.length === 1 &&
        calls[0][1].includes('Ann') && calls[0][1].includes('Chat &lt;1&gt;') &&
        calls[0][1].includes('Rule &lt;1&gt;') && calls[0][1].includes('https://asb.example/rules/-9950') &&
        calls[0][1].includes('{unknown}') &&
        calls[0][2].reply_parameters?.message_id === 12 &&
        calls[0][2].reply_markup?.inline_keyboard?.[0]?.[0]?.url === 'https://asb.example/rules/-9950',
      JSON.stringify(calls)
    );

    // Нет appUrl и нет названия чата: используется placeholderChat, без кнопки правил.
    delete process.env.APP_URL;
    res = await sendWelcome({
      ...base,
      chat: null,
      settings: { locale: 'en', welcome: { enabled: true, text: 'Hi {chat}' } },
    });
    check(
      'welcome: missing appUrl/chat title falls back without rules button',
      res?.message_id === 77 && calls.length === 2 &&
        !calls[1][2].reply_markup && !('reply_parameters' in calls[1][2]) &&
        calls[1][1].length > 3,
      JSON.stringify(calls[1])
    );

    // Ошибка отправки: предупреждение и null.
    const failing = { api: { sendMessage: async () => { throw { description: 'welcome failed' }; } }, chatId: -9951, chat: { title: 'C' }, user: { id: 1 }, settings: { locale: 'en', welcome: { enabled: true, text: 'Hi' } } };
    res = await sendWelcome(failing);
    check('welcome: send failure logs warning and returns null', res === null && warnings.some((w) => w.includes('welcome failed')), JSON.stringify(warnings));
  } finally {
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    console.warn = prevWarn;
  }
});

test('telegram coverage: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL TELEGRAM COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
