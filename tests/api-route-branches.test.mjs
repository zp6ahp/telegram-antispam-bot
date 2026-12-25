import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
delete process.env.FIRST_RUN_PASSWORD;
delete process.env.FIRST_RUN_PIN;
delete process.env.CRON_SECRET;
process.env.SETUP_SECRET = 'setup_12345678';
process.env.SESSION_SECRET = 'route-branches-fixed-session-secret';

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const { t } = await import(lib('i18n/index.js'));
const { clearRateLimit } = await import(lib('rate-limit.js'));
const setupRoute = await import(app('api/setup/route.js'));
const loginRoute = await import(app('api/auth/login/route.js'));
const telegramRoute = await import(app('api/auth/telegram/route.js'));
const meRoute = await import(app('api/auth/me/route.js'));
const adsRoute = await import(app('api/admin/ads/route.js'));
const cronRoute = await import(app('api/admin/system/cron/route.js'));
const webhookRoute = await import(app('api/webhook/route.js'));

const LOCALES = ['en', 'ru', 'es'];
let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

function makeReq(url, { locale = 'en', cookie = '', body, method = 'GET', ip = '10.45.0.10', headers = {} } = {}) {
  const h = { 'x-asb-locale': locale, 'x-forwarded-for': ip, ...headers };
  if (cookie) h.cookie = cookie;
  if (body !== undefined) h['content-type'] = 'application/json';
  return new Request(url, {
    method,
    headers: h,
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}

const cookieFor = (uid = 123456, via = 'telegram') =>
  serializeSessionCookie(makeSession({ uid, name: 'Admin', via, authVersion: 1 })).split(';')[0];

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

/** Подменяет Upstash Redis REST-ответы для проверки ветвей хранилища. */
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

test('auth success branches: login 200+cookie, telegram 200+cookie, me 200', async () => {
  const env = snapshotEnv();

  try {
    // LOGIN 200 + HttpOnly cookie, локализованное имя роли.
    {
      const saved = snapshotEnv();
      process.env.ADMIN_PASSWORD = 'secretpass123';
      delete process.env.ADMIN_IDS;
      delete process.env.ADMIN_ID;
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      await store.kvDel('app:config');
      try {
        for (const locale of LOCALES) {
          const ip = '10.45.0.11';
          await clearRateLimit(`loginfail:${ip}`);
          const res = await loginRoute.POST(makeReq('https://example.test/api/auth/login', {
            method: 'POST', locale, ip, body: { password: 'secretpass123' },
          }));
          const body = await res.json();
          const cookie = res.headers.get('set-cookie') || '';
          check(
            `login ${locale}: success 200, role localized, session cookie`,
            res.status === 200 && body.ok === true &&
              body.user?.global === true && body.user?.via === 'password' &&
              body.user?.name === t(locale, 'api.roleAdmin') &&
              /asb_session=/.test(cookie) && /HttpOnly/.test(cookie) && /SameSite=Lax/.test(cookie),
            JSON.stringify({ status: res.status, body, cookie: cookie.slice(0, 60) })
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // TELEGRAM 200 + cookie: валидная подпись initData.
    {
      const saved = snapshotEnv();
      process.env.BOT_TOKEN = '123:test';
      process.env.ADMIN_IDS = '777';
      delete process.env.ADMIN_PASSWORD;
      await store.kvDel('app:config');
      try {
        const token = process.env.BOT_TOKEN;
        const pairs = Object.entries({
          auth_date: Math.floor(Date.now() / 1000),
          query_id: 'q-e2e',
          user: JSON.stringify({ id: 777, first_name: 'Test', last_name: 'User', username: 'tester' }),
        }).map(([k, v]) => [k, String(v)]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        const dcs = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
        const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
        const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
        const initData = new URLSearchParams({ ...Object.fromEntries(pairs), hash }).toString();
        for (const locale of LOCALES) {
          const res = await telegramRoute.POST(makeReq('https://example.test/api/auth/telegram', {
            method: 'POST', locale, body: { initData },
          }));
          const body = await res.json();
          const cookie = res.headers.get('set-cookie') || '';
          check(
            `telegram ${locale}: success 200, global user, session cookie`,
            res.status === 200 && body.ok === true &&
              body.user?.id === 777 && body.user?.name === 'Test User' &&
              body.user?.via === 'telegram' && body.user?.global === true &&
              /asb_session=/.test(cookie) && /HttpOnly/.test(cookie),
            JSON.stringify({ status: res.status, body, cookie: cookie.slice(0, 60) })
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // ME 200: авторизованный глобальный админ получает список чатов.
    {
      const saved = snapshotEnv();
      process.env.ADMIN_IDS = '123456';
      process.env.BOT_TOKEN = '123:test';
      delete process.env.ADMIN_PASSWORD;
      const chatId = -9880;
      await store.kvDel('app:config');
      await chatdata.saveChatInfo({ id: chatId, title: 'Me Chat', type: 'supergroup', username: 'me_chat' }, { active: true });
      try {
        const cookie = cookieFor(123456);
        for (const locale of LOCALES) {
          const res = await meRoute.GET(makeReq('https://example.test/api/auth/me', { locale, cookie }));
          const body = await res.json();
          const chat = body.chats?.find((c) => c.id === chatId);
          check(
            `me ${locale}: success 200 with user and chat list`,
            res.status === 200 && body.ok === true &&
              body.user?.id === 123456 && body.user?.global === true &&
              body.canManageSystem === true && body.accessWarning === false &&
              chat?.title === 'Me Chat' && chat?.username === 'me_chat' && chat?.active === true,
            JSON.stringify({ status: res.status, body }).slice(0, 350)
          );
        }
      } finally {
        await chatdata.removeChat(chatId).catch(() => {});
        restoreEnv(saved);
      }
    }
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('setup POST branch: drop=1 passes drop_pending_updates=true', async () => {
  const env = snapshotEnv();
  process.env.SETUP_SECRET = 'setup_12345678';
process.env.SESSION_SECRET = 'route-branches-fixed-session-secret';
  process.env.BOT_TOKEN = '123:test';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.ADMIN_IDS;
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');
  const calls = [];

  try {
    await withApi({
      setWebhook: async (url, opts) => { calls.push(['setWebhook', url, opts]); return true; },
      setMyCommands: async () => true,
      getWebhookInfo: async () => ({
        url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0,
        last_error_date: null, last_error_message: null, allowed_updates: ['message'],
      }),
    }, async () => {
      for (const locale of LOCALES) {
        calls.length = 0;
        const res = await setupRoute.POST(makeReq(
          'https://example.test/api/setup?secret=setup_12345678&drop=1',
          { method: 'POST', locale, body: {} }
        ));
        const body = await res.json();
        const setCall = calls.find((c) => c[0] === 'setWebhook');
        check(
          `setup POST ${locale}: drop=1 sets drop_pending_updates=true`,
          res.status === 200 && body.ok === true && Boolean(setCall) &&
            setCall[2]?.drop_pending_updates === true &&
            body.warnings.includes(t(locale, 'api.setup.warningRedis')),
          JSON.stringify(body).slice(0, 250)
        );

        calls.length = 0;
        const res2 = await setupRoute.POST(makeReq(
          'https://example.test/api/setup?secret=setup_12345678',
          { method: 'POST', locale, body: {} }
        ));
        const body2 = await res2.json();
        const setCall2 = calls.find((c) => c[0] === 'setWebhook');
        check(
          `setup POST ${locale}: without drop keeps drop_pending_updates=false`,
          res2.status === 200 && body2.ok === true && setCall2?.[2]?.drop_pending_updates === false,
          JSON.stringify(body2).slice(0, 200)
        );
      }
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('ads error branches: savePostFailed, deletePostFailed and ADS_BUSY', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  delete process.env.ADMIN_PASSWORD;
  const cookie = cookieFor(123456);
  const chatId = -9871;
  const adId = 'ad-1';
  const adRecord = {
    id: adId, chatId, name: 'Old', text: 'Old', enabled: true,
    schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
    nextRunAt: 0, updatedAt: 1,
  };
  const decide = (cmd) => {
    const [op, key] = cmd;
    if (op === 'GET' && key === `ads:${chatId}`) return { result: JSON.stringify([adRecord]) };
    if (op === 'SET' && key === `ads:${chatId}`) return { error: 'E2E_REDIS_WRITE_FAILED' };
    if (op === 'SET' && key === 'ads:lock') return { result: 'OK' };
    if (op === 'EVAL') return { result: 1 };
    if (op === 'GET') return { result: null };
    return { result: 1 };
  };

  try {
    // savePostFailed (PUT) и deletePostFailed (DELETE) при ошибке записи в Redis.
    const expectedStoreError = 'Redis SET error: E2E_REDIS_WRITE_FAILED';
    await withRedisMock(decide, async () => {
      for (const locale of LOCALES) {
        let res = await adsRoute.PUT(makeReq('https://example.test/api/admin/ads', {
          method: 'PUT', locale, cookie,
          body: { chatId, id: adId, name: 'Updated', text: 'Updated', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
        }));
        let body = await res.json();
        check(
          `ads PUT ${locale}: savePostFailed localized 500 with error param`,
          res.status === 500 && body.code === 'api.savePostFailed' &&
            body.error === t(locale, 'api.savePostFailed', { error: expectedStoreError }),
          JSON.stringify(body)
        );

        res = await adsRoute.DELETE(makeReq(`https://example.test/api/admin/ads?chatId=${chatId}&id=${adId}`, {
          method: 'DELETE', locale, cookie,
        }));
        body = await res.json();
        check(
          `ads DELETE ${locale}: deletePostFailed localized 500 with error param`,
          res.status === 500 && body.code === 'api.deletePostFailed' &&
            body.error === t(locale, 'api.deletePostFailed', { error: expectedStoreError }),
          JSON.stringify(body)
        );
      }
    });

    // ADS_BUSY: глобальная блокировка рекламы удерживается -> 409 api.ads.busy.
    await store.kvDel('ads:lock');
    await store.kvSet('ads:lock', 'held-by-test', 120);
    try {
      const res = await adsRoute.PUT(makeReq('https://example.test/api/admin/ads', {
        method: 'PUT', locale: 'en', cookie,
        body: { chatId, id: adId, name: 'Busy', text: 'Busy', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
      }));
      const body = await res.json();
      check(
        'ads PUT: ADS_BUSY localized 409',
        res.status === 409 && body.code === 'api.ads.busy' &&
          body.error === t('en', 'api.ads.busy'),
        JSON.stringify(body)
      );
    } finally {
      await store.kvDel('ads:lock');
    }
  } finally {
    await store.kvDel('ads:lock');
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('cron readFailed branch: /api/admin/system/cron returns localized api.cron.readFailed', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  delete process.env.ADMIN_PASSWORD;
  const cookie = cookieFor(123456);
  const prevError = console.error;
  console.error = () => {};

  try {
    await store.kvDel('app:config');
    const decide = (cmd) => {
      if (cmd[0] === 'GET' && cmd[1] === 'cron:ads:last') throw new Error('cron redis down');
      if (cmd[0] === 'GET') return { result: null };
      return { result: 1 };
    };
    await withRedisMock(decide, async () => {
      for (const locale of LOCALES) {
        const res = await cronRoute.GET(makeReq('https://example.test/api/admin/system/cron', { locale, cookie }));
        const body = await res.json();
        check(
          `system/cron ${locale}: readFailed localized 500`,
          res.status === 500 && body.code === 'api.cron.readFailed' &&
            body.error === t(locale, 'api.cron.readFailed'),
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

test('webhook route: plain-text 503/403 responses documented and not localized', async () => {
  const env = snapshotEnv();
  const prevError = console.error;
  console.error = () => {};
  delete process.env.BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.ADMIN_IDS;
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');

  try {
    // 503: секрет вебхука не настроен (plain text, даже с locale=ru).
    process.env.TELEGRAM_WEBHOOK_SECRET = '';
    let res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
      method: 'POST', locale: 'ru', body: {},
      headers: { 'x-telegram-bot-api-secret-token': 'anything' },
    }));
    let text = await res.text();
    check(
      'webhook POST: missing secret -> 503 plain text',
      res.status === 503 && text === 'webhook secret is not configured' &&
        /text\/plain/.test(res.headers.get('content-type') || ''),
      JSON.stringify({ status: res.status, text, type: res.headers.get('content-type') })
    );

    // 403: неверный секрет (plain text, не JSON и не локализован).
    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
    res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
      method: 'POST', locale: 'ru', body: {},
      headers: { 'x-telegram-bot-api-secret-token': 'wrong' },
    }));
    text = await res.text();
    check(
      'webhook POST: wrong secret -> 403 plain text forbidden',
      res.status === 403 && text === 'forbidden' &&
        /text\/plain/.test(res.headers.get('content-type') || ''),
      JSON.stringify({ status: res.status, text, type: res.headers.get('content-type') })
    );

    // 503: ошибка чтения конфигурации -> service unavailable.
    {
      const saved = snapshotEnv();
      const prevFetch = globalThis.fetch;
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.mock';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'mock';
      globalThis.fetch = async () => { throw new Error('redis down'); };
      try {
        res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
          method: 'POST', locale: 'es', body: {},
          headers: { 'x-telegram-bot-api-secret-token': 'secret_12345678' },
        }));
        text = await res.text();
        check(
          'webhook POST: config read failure -> 503 plain text service unavailable',
          res.status === 503 && text === 'service unavailable' &&
            /text\/plain/.test(res.headers.get('content-type') || ''),
          JSON.stringify({ status: res.status, text })
        );
      } finally {
        globalThis.fetch = prevFetch;
        restoreEnv(saved);
      }
    }

    // 200: корректный секрет и пустое тело -> JSON ok (без обработки).
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    res = await webhookRoute.POST(makeReq('https://example.test/api/webhook', {
      method: 'POST', body: 'not-json',
      headers: { 'x-telegram-bot-api-secret-token': 'secret_12345678' },
    }));
    const body = await res.json();
    check(
      'webhook POST: valid secret and invalid JSON -> 200 ok',
      res.status === 200 && body.ok === true,
      JSON.stringify(body)
    );

    // GET health-check.
    res = await webhookRoute.GET();
    const health = await res.json();
    check(
      'webhook GET: health JSON',
      res.status === 200 && health.ok === true && health.service === 'telegram-antispam-bot',
      JSON.stringify(health)
    );

    // Документация фиксирует plain-text контракт.
    const docs = await import('node:fs').then((fs) => fs.readFileSync(path.resolve(ROOT_DIR, 'docs/api-errors.md'), 'utf8'));
    check(
      'docs/api-errors documents plain-text /api/webhook responses',
      docs.includes('/api/webhook') && docs.includes('webhook secret is not configured') &&
        docs.includes('service unavailable') && docs.includes('forbidden'),
      'docs missing webhook plain-text notes'
    );
  } finally {
    console.error = prevError;
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route branches: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL API ROUTE BRANCH TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
