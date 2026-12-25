import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

const ENV_KEYS = ['BOT_TOKEN', 'TELEGRAM_BOT_TOKEN', 'APP_URL', 'ADMIN_IDS', 'ADMIN_ID', 'ADMIN_PASSWORD',
  'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'SESSION_SECRET'];
const snapshotEnv = () => Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const restoreEnv = (snap) => {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
};
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example';
process.env.SESSION_SECRET = 'auth-moderation-extra-secret';

const store = await import(lib('store.js'));
const { makeSession, serializeSessionCookie, getSession } = await import(lib('auth.js'));
const { hmac, COOKIE_NAME } = await import(lib('auth/session-token.js'));
const { replyHtml, ensureAdmin } = await import(lib('bot/helpers/replies.js'));
const { isChannelForward, analyzeCaps, analyzeEmoji } = await import(lib('moderation/text/content.js'));
const { runFilters } = await import(lib('moderation/filters.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const { t, DEFAULT_LOCALE } = await import(lib('i18n/index.js'));
const { ctxLocale, resolveCtxLocale, resolveCtxState, userLocale } = await import(lib('bot/helpers/locale.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('getSession branches: password/telegram/av/revoked/name fallback', async () => {
  const saved = snapshotEnv();
  await store.kvDel('app:config');
  const reqWith = (token) => new Request('https://example.test/', { headers: { cookie: `${COOKIE_NAME}=${token}` } });
  const sign = (payload) => {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${hmac(body)}`;
  };
  const tokenFrom = (session) => serializeSessionCookie(session).split(';')[0].slice(`${COOKIE_NAME}=`.length);
  try {
    check('getSession: no cookie -> null', (await getSession(new Request('https://example.test/'))) === null);
    check('getSession: malformed cookie -> null', (await getSession(reqWith('bad.token'))) === null);

    process.env.ADMIN_PASSWORD = 'secretpass123';
    delete process.env.ADMIN_IDS;
    let session = await getSession(reqWith(tokenFrom(makeSession({ uid: 0, name: 'Admin', via: 'password', authVersion: 1 }))));
    check('getSession: password session is global', session?.via === 'password' && session?.global === true, JSON.stringify(session));

    // name fallback
    const fallbackToken = sign({ uid: 0, name: '', via: 'password', av: 1, sid: 'sid-fallback', exp: Date.now() + 60000 });
    session = await getSession(reqWith(fallbackToken));
    check('getSession: empty name falls back to common.user', session?.name === t(DEFAULT_LOCALE, 'common.user'), JSON.stringify(session));

    // av mismatch
    session = await getSession(reqWith(tokenFrom(makeSession({ uid: 0, name: 'Admin', via: 'password', authVersion: 2 }))));
    check('getSession: authVersion mismatch -> null', session === null, JSON.stringify(session));

    // password session without configured password
    delete process.env.ADMIN_PASSWORD;
    session = await getSession(reqWith(tokenFrom(makeSession({ uid: 0, name: 'Admin', via: 'password', authVersion: 1 }))));
    check('getSession: password session rejected when password not configured', session === null, JSON.stringify(session));

    // telegram non-global
    process.env.ADMIN_IDS = '123456';
    session = await getSession(reqWith(tokenFrom(makeSession({ uid: 999, name: 'Not admin', via: 'telegram', authVersion: 1 }))));
    check('getSession: telegram non-global has global=false', session?.global === false && session?.via === 'telegram', JSON.stringify(session));

    // revoked sid (fresh bypasses negative cache)
    const revokedSession = makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 });
    await store.kvSet(`session:revoked:${revokedSession.sid}`, '1', 60);
    try {
      session = await getSession(reqWith(tokenFrom(revokedSession)), { fresh: true });
      check('getSession: revoked sid -> null', session === null, JSON.stringify(session));
    } finally {
      await store.kvDel(`session:revoked:${revokedSession.sid}`);
    }
  } finally {
    restoreEnv(saved);
  }
});

test('replyHtml and ensureAdmin branches', async () => {
  const saved = snapshotEnv();
  const prevWarn = console.warn;
  console.warn = () => {};
  const calls = [];
  let memberBehavior = 'member';
  const mockApi = {
    sendMessage: async (chatId, text, options) => {
      calls.push([chatId, text, options]);
      if (memberBehavior === 'sendFail') throw new Error('send failed');
      return { message_id: 1 };
    },
    getChatMember: async () => {
      if (memberBehavior === 'throw') throw new Error('telegram down');
      return { status: 'member', custom_title: '' };
    },
  };
  globalThis.__asbApi = mockApi;
  globalThis.__asbApiToken = '123:test';
  try {
    const ok = await replyHtml({ api: mockApi, chat: { id: -9800 }, msg: { message_id: 5 } }, 'hi');
    check('replyHtml: success returns result', ok?.message_id === 1, JSON.stringify(ok));
    memberBehavior = 'sendFail';
    const failed = await replyHtml({ api: mockApi, chat: { id: -9800 }, msg: { message_id: 5 } }, 'hi');
    check('replyHtml: send failure returns null', failed === null);
    memberBehavior = 'member';

    check('ensureAdmin: missing chat -> false', (await ensureAdmin({})) === false);

    let replied = 0;
    let replyThrows = true;
    const privateCtx = {
      chat: { id: 1, type: 'private' }, from: { id: 1 },
      reply: async () => { replied++; if (replyThrows) throw new Error('blocked'); },
    };
    check('ensureAdmin: private chat -> false and reply error swallowed', (await ensureAdmin(privateCtx)) === false && replied === 1);
    replyThrows = false;
    check('ensureAdmin: private chat -> false and reply sent', (await ensureAdmin(privateCtx)) === false && replied === 2);

    process.env.ADMIN_IDS = '111';
    await store.kvDel('member:-9801:111');
    check('ensureAdmin: global admin -> true', (await ensureAdmin({ chat: { id: -9801, type: 'supergroup' }, from: { id: 111 } })) === true);
    delete process.env.ADMIN_IDS;

    // settings preloaded: locale inferred from settings, no getSettings call needed.
    await store.kvDel('member:-9802:222');
    memberBehavior = 'throw';
    const beforeUnknown = calls.length;
    const unknownOk = await ensureAdmin(
      { api: mockApi, chat: { id: -9802, type: 'supergroup' }, from: { id: 222 }, msg: { message_id: 1 } },
      { settings: sanitizeSettings({}) }
    );
    check(
      'ensureAdmin: unknown status replies adminCheckFailed',
      unknownOk === false && calls.length > beforeUnknown && /проверить|Не удалось/.test(calls.at(-1)?.[1] || ''),
      JSON.stringify(calls.at(-1))
    );

    memberBehavior = 'member';
    await store.kvDel('member:-9803:222');
    const beforeNonAdmin = calls.length;
    const nonAdminOk = await ensureAdmin({ api: mockApi, chat: { id: -9803, type: 'supergroup' }, from: { id: 222 }, msg: { message_id: 1 } });
    check(
      'ensureAdmin: non-admin replies adminsOnly',
      nonAdminOk === false && calls.length > beforeNonAdmin && calls.at(-1)?.[1]?.length > 0,
      JSON.stringify(calls.at(-1))
    );
  } finally {
    console.warn = prevWarn;
    restoreEnv(saved);
    if (globalThis.__asbApi === mockApi) { delete globalThis.__asbApi; delete globalThis.__asbApiToken; }
  }
});

test('filters and content branches: forwards variants, flood and duplicates hits', async () => {
  check(
    'isChannelForward: null/automatic/forward_from_chat variants',
    isChannelForward(null) === false &&
      isChannelForward({ is_automatic_forward: true, forward_origin: { type: 'channel' } }) === false &&
      isChannelForward({ forward_from_chat: { type: 'channel' } }) === true &&
      isChannelForward({ forward_from_chat: { type: 'user' } }) === false
  );
  check(
    'content helpers: short caps and light emoji are not violations',
    analyzeCaps('AB', { minLength: 5, percent: 50 })?.hit === false &&
      analyzeCaps('', { minLength: 1, percent: 50 })?.hit === false &&
      analyzeEmoji('😀', { maxCount: 2 })?.hit === false
  );
  check(
    'locale helpers: null/private/group fallbacks',
    ctxLocale(null) === DEFAULT_LOCALE &&
      ctxLocale({ chat: { type: 'private' }, from: { language_code: 'es-MX' } }) === 'es' &&
      userLocale({ from: { language_code: 'ru-RU' } }) === 'ru' &&
      (await resolveCtxLocale({ chat: null })) === DEFAULT_LOCALE &&
      (await resolveCtxLocale({ chat: { id: -9997, type: 'group' } })) === DEFAULT_LOCALE &&
      (await resolveCtxState(null)).settings === null &&
      (await resolveCtxState({ chat: { id: -9998, type: 'group' } })).settings !== null
  );

  const base = {
    links: { enabled: false }, stopWords: { enabled: false }, caps: { enabled: false },
    emoji: { enabled: false }, flood: { enabled: false }, duplicates: { enabled: false },
  };
  const forwardsSettings = sanitizeSettings({ ...base, forwards: { enabled: true, blockChannelSenders: true } });
  const fwd = await runFilters({
    msg: { forward_origin: { type: 'channel' } }, chatId: -9900, userId: 1, settings: forwardsSettings,
  });
  check('runFilters: forwards hit', fwd?.filter === 'forwards', JSON.stringify(fwd));

  const floodSettings = sanitizeSettings({ ...base, flood: { enabled: true, count: 2, windowSec: 60, action: 'delete' } });
  let floodHit = null;
  for (let i = 0; i < 2; i++) {
    floodHit = await runFilters({ msg: { text: '' }, chatId: -9901, userId: 2, settings: floodSettings });
  }
  check('runFilters: flood violation on second message', floodHit?.filter === 'flood', JSON.stringify(floodHit));

  const dupSettings = sanitizeSettings({ ...base, duplicates: { enabled: true, count: 2, windowSec: 60, action: 'delete' } });
  let dupHit = null;
  for (let i = 0; i < 2; i++) {
    dupHit = await runFilters({ msg: { text: 'same spam text' }, chatId: -9902, userId: 3, settings: dupSettings });
  }
  check('runFilters: duplicates violation on second message', dupHit?.filter === 'duplicates', JSON.stringify(dupHit));

  const none = await runFilters({ msg: { text: 'clean' }, chatId: -9903, userId: 4, settings: sanitizeSettings(base) });
  check('runFilters: no filters hit -> null', none === null, JSON.stringify(none));
});

test('auth moderation extra: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL AUTH/MODERATION EXTRA TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
