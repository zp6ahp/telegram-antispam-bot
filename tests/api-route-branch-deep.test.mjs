import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;
const app = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'app', name)).href;

const ENV_KEYS = [
  'BOT_TOKEN', 'TELEGRAM_BOT_TOKEN', 'APP_URL', 'NEXT_PUBLIC_APP_URL',
  'VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'SETUP_SECRET', 'FIRST_RUN_PASSWORD',
  'FIRST_RUN_PIN', 'CRON_SECRET', 'ADMIN_IDS', 'ADMIN_ID', 'ADMIN_PASSWORD',
  'TELEGRAM_WEBHOOK_SECRET', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN',
  'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'SESSION_SECRET',
];
const snapshotEnv = () => Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const restoreEnv = (snap) => {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
};

delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
process.env.SETUP_SECRET = 'setup_12345678';
process.env.SESSION_SECRET = 'route-deep-fixed-session-secret';

const store = await import(lib('store.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const { t } = await import(lib('i18n/index.js'));
const { createAd } = await import(lib('ads/repository.js'));
const { normalizeAdInput } = await import(lib('ads/validation.js'));
const setupRoute = await import(app('api/setup/route.js'));
const systemHandlers = await import(app('api/admin/system/handlers.js'));
const webhookRoute = await import(app('api/webhook/route.js'));
const adsSendRoute = await import(app('api/admin/ads/send/route.js'));
const chatRoute = await import(app('api/admin/chats/[chatId]/route.js'));

const LOCALES = ['en', 'ru', 'es'];
let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

function makeReq(url, { locale = 'en', cookie = '', body, method = 'GET', headers = {} } = {}) {
  const h = { 'x-asb-locale': locale, ...headers };
  if (cookie) h.cookie = cookie;
  if (body !== undefined) h['content-type'] = 'application/json';
  return new Request(url, {
    method,
    headers: h,
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}

const cookieFor = (uid = 123456) =>
  serializeSessionCookie(makeSession({ uid, name: 'Admin', via: 'telegram', authVersion: 1 })).split(';')[0];

const withApi = async (api, fn) => {
  const prevApi = globalThis.__asbApi;
  const prevToken = globalThis.__asbApiToken;
  globalThis.__asbApi = api;
  globalThis.__asbApiToken = process.env.BOT_TOKEN || '123:test';
  try {
    return await fn();
  } finally {
    if (prevApi === undefined) delete globalThis.__asbApi;
    else globalThis.__asbApi = prevApi;
    if (prevToken === undefined) delete globalThis.__asbApiToken;
    else globalThis.__asbApiToken = prevToken;
  }
};

const withRedisMock = async (decide, fn) => {
  const saved = snapshotEnv();
  const prevFetch = globalThis.fetch;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.mock';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token';
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    if (!target.includes('/pipeline')) throw new Error(`unexpected fetch ${target}`);
    const cmds = JSON.parse(init.body || '[]');
    const out = [];
    for (const cmd of cmds) out.push(await decide(cmd));
    return { ok: true, status: 200, json: async () => out };
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = prevFetch;
    restoreEnv(saved);
  }
};

test('system handlers: readFailed, saveFailed and savedRereadFailed branches', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  delete process.env.ADMIN_PASSWORD;
  const cookie = cookieFor();
  const prevError = console.error;
  console.error = () => {};

  try {
    // GET: сбой getConfig внутри try -> api.system.readFailed.
    let appConfigGets = 0;
    await withRedisMock((cmd) => {
      const [op, key] = cmd;
      if (op === 'GET' && key === 'app:config') {
        appConfigGets++;
        if (appConfigGets % 2 === 0) throw new Error('config read failed');
        return { result: null };
      }
      if (op === 'GET') return { result: null };
      if (op === 'EVAL') return { result: 1 };
      return { result: 'OK' };
    }, async () => {
      for (const locale of LOCALES) {
        const res = await systemHandlers.handleSystemGet(makeReq('https://example.test/api/admin/system', { locale, cookie }));
        const body = await res.json();
        check(
          `handlers GET ${locale}: readFailed localized 500`,
          res.status === 500 && body.code === 'api.system.readFailed' &&
            body.error === t(locale, 'api.system.readFailed'),
          JSON.stringify(body)
        );
      }
    });

    // PUT: сбой записи app:config внутри updateSystemConfig -> api.system.saveFailed.
    await withRedisMock((cmd) => {
      const [op, key] = cmd;
      if (op === 'GET') return { result: null };
      if (op === 'SET' && key === 'lock:config') return { result: 'OK' };
      if (op === 'SET' && key === 'app:config') return { error: 'E2E_CONFIG_WRITE_FAILED' };
      if (op === 'EVAL') return { result: 1 };
      return { result: 'OK' };
    }, async () => {
      for (const locale of LOCALES) {
        const res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
          method: 'PUT', locale, cookie, body: { appUrl: 'https://new.example', skipWebhook: true },
        }));
        const body = await res.json();
        check(
          `handlers PUT ${locale}: saveFailed localized 500`,
          res.status === 500 && body.code === 'api.system.saveFailed' &&
            body.error === t(locale, 'api.system.saveFailed'),
          JSON.stringify(body)
        );
      }
    });

    // PUT: сохранение прошло, но повторное чтение конфигурации упало -> savedRereadFailed.
    let appGets = 0;
    await withRedisMock((cmd) => {
      const [op, key] = cmd;
      if (op === 'GET' && key === 'app:config') {
        appGets++;
        if (appGets % 3 === 0) throw new Error('reread failed');
        return { result: null };
      }
      if (op === 'GET') return { result: null };
      if (op === 'SET' && key === 'lock:config') return { result: 'OK' };
      if (op === 'SET' && key === 'app:config') return { result: 'OK' };
      if (op === 'EVAL') return { result: 1 };
      return { result: 'OK' };
    }, async () => {
      for (const locale of LOCALES) {
        const res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
          method: 'PUT', locale, cookie, body: { appUrl: 'https://reread.example', skipWebhook: true },
        }));
        const body = await res.json();
        check(
          `handlers PUT ${locale}: savedRereadFailed localized 500`,
          res.status === 500 && body.code === 'api.setup.savedRereadFailed' &&
            body.error === t(locale, 'api.setup.savedRereadFailed'),
          JSON.stringify(body)
        );
      }
    });
  } finally {
    console.error = prevError;
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('setup route: non-coded catch is sanitized and not localized', async () => {
  const env = snapshotEnv();
  process.env.SETUP_SECRET = 'setup_12345678';
  process.env.BOT_TOKEN = '123:test';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.ADMIN_IDS;
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');

  try {
    await withApi({
      setWebhook: async () => { throw new Error('bad https://api.telegram.org/bot123:test/setWebhook'); },
    }, async () => {
      const res = await setupRoute.GET(makeReq('https://example.test/api/setup?secret=setup_12345678', { locale: 'es' }));
      const body = await res.json();
      check(
        'setup GET: plain Error catch returns sanitized JSON 500',
        res.status === 500 && body.ok === false && body.code === undefined &&
          body.error === 'bad Telegram API' &&
          !body.error.includes('123:test') && !/api\.telegram\.org/.test(body.error),
        JSON.stringify(body)
      );
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('webhook route: configured=false without token, update handling and update error catch', async () => {
  const env = snapshotEnv();
  delete process.env.BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  await store.kvDel('app:config');
  const prevError = console.error;
  console.error = () => {};
  const headers = { 'x-telegram-bot-api-secret-token': 'secret_12345678' };

  try {
    // Валидный JSON, но токен бота не настроен -> configured:false.
    let res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
      method: 'POST', body: { update_id: 1 }, headers,
    }));
    let body = await res.json();
    check(
      'webhook POST: valid update without bot token -> 200 configured:false',
      res.status === 200 && body.ok === true && body.configured === false,
      JSON.stringify(body)
    );

    // Токен есть: handleUpdate получает update через замоканный bot init.
    const prevBot = globalThis.__asbBot;
    const prevToken = globalThis.__asbBotToken;
    const prevInit = globalThis.__asbBotInit;
    try {
      process.env.BOT_TOKEN = '123:test';
      const updates = [];
      const fakeBot = {
        handleUpdate: async (update) => { updates.push(update); },
      };
      globalThis.__asbBot = fakeBot;
      globalThis.__asbBotToken = '123:test';
      globalThis.__asbBotInit = Promise.resolve(fakeBot);
      res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
        method: 'POST', body: { update_id: 2 }, headers,
      }));
      body = await res.json();
      check(
        'webhook POST: update forwarded to handleUpdate',
        res.status === 200 && body.ok === true && updates.length === 1 && updates[0].update_id === 2,
        JSON.stringify({ body, updates })
      );

      fakeBot.handleUpdate = async () => { throw new Error('handler boom'); };
      res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
        method: 'POST', body: { update_id: 3 }, headers,
      }));
      body = await res.json();
      check(
        'webhook POST: handleUpdate error is caught and still returns 200 ok',
        res.status === 200 && body.ok === true,
        JSON.stringify(body)
      );
    } finally {
      if (prevBot === undefined) delete globalThis.__asbBot; else globalThis.__asbBot = prevBot;
      if (prevToken === undefined) delete globalThis.__asbBotToken; else globalThis.__asbBotToken = prevToken;
      if (prevInit === undefined) delete globalThis.__asbBotInit; else globalThis.__asbBotInit = prevInit;
    }
  } finally {
    console.error = prevError;
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('ads send route: success 200, uncoded send failure 400 and catch 500', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  process.env.BOT_TOKEN = '123:test';
  delete process.env.ADMIN_PASSWORD;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  const cookie = cookieFor();
  const chatId = '-9890';
  const prevError = console.error;
  console.error = () => {};

  try {
    const fields = normalizeAdInput({
      name: 'Send Route', text: 'Hello route',
      schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
    }).fields;
    const ad = await createAd(chatId, fields);

    await withApi({ sendMessage: async () => ({ message_id: 42 }) }, async () => {
      const res = await adsSendRoute.POST(makeReq('https://example.test/api/admin/ads/send', {
        method: 'POST', locale: 'en', cookie, body: { chatId, id: ad.id },
      }));
      const body = await res.json();
      check(
        'ads send: success 200 returns updated post',
        res.status === 200 && body.ok === true && body.ad?.id === ad.id &&
          body.ad.lastMessageId === 42 && body.ad.sentCount === 1,
        JSON.stringify(body)
      );
    });

    // Ошибка отправки без кода (Telegram вернул ошибку) -> 400 с сообщением результата.
    await withApi({ sendMessage: async () => { throw new Error('chat not found'); } }, async () => {
      const res = await adsSendRoute.POST(makeReq('https://example.test/api/admin/ads/send', {
        method: 'POST', locale: 'en', cookie, body: { chatId, id: ad.id },
      }));
      const body = await res.json();
      check(
        'ads send: uncoded failure returns 400 with dynamic error and ad',
        res.status === 400 && body.ok === false && body.code === undefined &&
          body.error === 'chat not found' && body.ad?.id === ad.id,
        JSON.stringify(body)
      );
    });

    // Catch: нет токена бота -> getApi бросает -> api.sendPostFailed 500 (en/ru/es).
    delete process.env.BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    for (const locale of LOCALES) {
      const res = await adsSendRoute.POST(makeReq('https://example.test/api/admin/ads/send', {
        method: 'POST', locale, cookie, body: { chatId, id: ad.id },
      }));
      const body = await res.json();
      check(
        `ads send catch ${locale}: sendPostFailed localized 500`,
        res.status === 500 && body.code === 'api.sendPostFailed' &&
          body.error === t(locale, 'api.sendPostFailed'),
        JSON.stringify(body)
      );
    }
  } finally {
    console.error = prevError;
    await store.kvDel(`ads:${chatId}`);
    await store.kvDel('ads:lock');
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('chat route: saveSettings and removeChat failures return localized 500', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  delete process.env.ADMIN_PASSWORD;
  const cookie = cookieFor();
  const chatId = -9891;
  const info = {
    id: chatId, title: 'Deep Chat', username: '', type: 'supergroup',
    active: true, addedAt: 1, updatedAt: 1,
  };
  const params = { params: Promise.resolve({ chatId: String(chatId) }) };
  const decide = (cmd) => {
    const [op, key] = cmd;
    if (op === 'GET' && key === `chat:info:${chatId}`) return { result: JSON.stringify(info) };
    if (op === 'GET') return { result: null };
    if (op === 'SET' && key === `lock:settings:${chatId}`) return { result: 'OK' };
    if (op === 'SET' && key === `chat:settings:${chatId}`) return { error: 'E2E_CHAT_SAVE_FAILED' };
    if (op === 'SET') return { result: 'OK' };
    if (op === 'SCAN') return { result: ['0', []] };
    if (op === 'DEL') return { error: 'E2E_CHAT_DELETE_FAILED' };
    if (op === 'EVAL') return { result: 1 };
    return { result: 1 };
  };

  try {
    await withRedisMock(decide, async () => {
      for (const locale of LOCALES) {
        let res = await chatRoute.PUT(makeReq(`https://example.test/api/admin/chats/${chatId}`, {
          method: 'PUT', locale, cookie, body: { settings: { enabled: false } },
        }), params);
        let body = await res.json();
        check(
          `chat PUT ${locale}: saveChatSettingsFailed localized 500`,
          res.status === 500 && body.code === 'api.saveChatSettingsFailed' &&
            body.error === t(locale, 'api.saveChatSettingsFailed', { error: 'Redis SET error: E2E_CHAT_SAVE_FAILED' }),
          JSON.stringify(body)
        );

        res = await chatRoute.DELETE(makeReq(`https://example.test/api/admin/chats/${chatId}`, {
          method: 'DELETE', locale, cookie,
        }), params);
        body = await res.json();
        check(
          `chat DELETE ${locale}: deleteChatFailed localized 500`,
          res.status === 500 && body.code === 'api.deleteChatFailed' &&
            body.error === t(locale, 'api.deleteChatFailed', { error: 'Redis DEL error: E2E_CHAT_DELETE_FAILED' }),
          JSON.stringify(body)
        );
      }
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route branch deep: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL DEEP API ROUTE BRANCH TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
