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
  'KV_REST_API_URL', 'KV_REST_API_TOKEN',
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

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const { t } = await import(lib('i18n/index.js'));
const { clearRateLimit, hitRateLimit } = await import(lib('rate-limit.js'));
const setupRoute = await import(app('api/setup/route.js'));
const chatRoute = await import(app('api/admin/chats/[chatId]/route.js'));
const loginRoute = await import(app('api/auth/login/route.js'));
const telegramRoute = await import(app('api/auth/telegram/route.js'));
const meRoute = await import(app('api/auth/me/route.js'));
const adsRoute = await import(app('api/admin/ads/route.js'));
const cronRoute = await import(app('api/cron/route.js'));
const cronAdsRoute = await import(app('api/cron/ads/route.js'));
const systemCronRoute = await import(app('api/admin/system/cron/route.js'));

const LOCALES = ['en', 'ru', 'es'];
let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

function makeReq(url, { locale = 'en', cookie = '', body, method = 'GET', ip = '10.30.40.50', headers = {} } = {}) {
  const parsedUrl = new URL(url);
  const legacySecret = parsedUrl.searchParams.get('secret');
  if (legacySecret) {
    parsedUrl.searchParams.delete('secret');
    url = parsedUrl.toString();
    headers = { authorization: `Bearer ${legacySecret}`, ...headers };
  }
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

test('route errors: /api/setup secret, AppError catch and success warnings in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.SETUP_SECRET = 'setup_12345678';
  process.env.BOT_TOKEN = '123:test';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.ADMIN_IDS;
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');

  try {
    for (const locale of LOCALES) {
      let res = await setupRoute.GET(makeReq('https://example.test/api/setup', { locale }));
      let body = await res.json();
      check(
        `setup GET ${locale}: secretInvalid localized`,
        res.status === 403 && body.code === 'api.setup.secretInvalid' &&
          body.error === t(locale, 'api.setup.secretInvalid'),
        JSON.stringify(body).slice(0, 200)
      );

      res = await setupRoute.DELETE(makeReq('https://example.test/api/setup', { method: 'DELETE', locale, body: {} }));
      body = await res.json();
      check(
        `setup DELETE ${locale}: secretWrong localized`,
        res.status === 403 && body.code === 'api.setup.secretWrong' &&
          body.error === t(locale, 'api.setup.secretWrong'),
        JSON.stringify(body)
      );
    }

    // AppError из applyWebhook: нет токена -> 500 + локализованный код.
    {
      const saved = snapshotEnv();
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      try {
        for (const locale of LOCALES) {
          const res = await setupRoute.GET(makeReq('https://example.test/api/setup?secret=setup_12345678', { locale }));
          const body = await res.json();
          check(
            `setup GET ${locale}: missing token AppError localized`,
            res.status === 500 && body.code === 'api.webhook.tokenMissing' &&
              body.error === t(locale, 'api.webhook.tokenMissing'),
            JSON.stringify(body)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // Успешный GET: предупреждение о memory-storage локализовано.
    const apiCalls = [];
    await withApi({
      setWebhook: async (url, opts) => { apiCalls.push(['setWebhook', url, opts]); return true; },
      setMyCommands: async () => true,
      getWebhookInfo: async () => ({
        url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0,
        last_error_date: null, last_error_message: null, allowed_updates: ['message'],
      }),
      deleteWebhook: async (opts) => { apiCalls.push(['deleteWebhook', opts]); return true; },
    }, async () => {
      for (const locale of LOCALES) {
        const res = await setupRoute.GET(makeReq(
          'https://example.test/api/setup?secret=setup_12345678',
          { locale, headers: { authorization: 'Bearer setup_12345678' } }
        ));
        const body = await res.json();
        check(
          `setup GET ${locale}: success localizes memory warning`,
          res.status === 200 && body.ok === true && body.storage === 'memory' &&
            body.warnings.includes(t(locale, 'api.setup.warningRedis')) &&
            !body.warnings.some((w) => w === 'api.setup.warningRedis'),
          JSON.stringify(body).slice(0, 250)
        );
      }
      const res = await setupRoute.DELETE(makeReq(
        'https://example.test/api/setup?secret=setup_12345678',
        { method: 'DELETE', locale: 'es', body: {} }
      ));
      const body = await res.json();
      check(
        'setup DELETE: success removes webhook',
        res.status === 200 && body.ok === true && body.webhook === 'removed' &&
          apiCalls.some((c) => c[0] === 'deleteWebhook'),
        JSON.stringify(body)
      );
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: /api/admin/chats/[chatId] codes and localization in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  process.env.BOT_TOKEN = '123:test';
  delete process.env.ADMIN_PASSWORD;
  const chatId = -9850;
  await chatdata.saveChatInfo({ id: chatId, title: 'Route Errors Chat', type: 'supergroup' }, { active: true });
  await chatdata.saveSettings(chatId, { enabled: true });
  const params = (id) => ({ params: Promise.resolve({ chatId: String(id) }) });
  const admin = cookieFor(123456);
  const member = cookieFor(456);
  const mockApi = {
    getChatMember: async () => ({ status: 'member', custom_title: '' }),
  };

  try {
    for (const locale of LOCALES) {
      let res = await chatRoute.GET(makeReq(`https://example.test/api/admin/chats/${chatId}`, { locale }), params(chatId));
      let body = await res.json();
      check(
        `chat GET ${locale}: unauthorized localized`,
        res.status === 401 && body.code === 'api.unauthorized' && body.error === t(locale, 'api.unauthorized'),
        JSON.stringify(body)
      );

      res = await chatRoute.GET(makeReq('https://example.test/api/admin/chats/bad', { locale, cookie: admin }), params('bad'));
      body = await res.json();
      check(
        `chat GET ${locale}: invalid id localized`,
        res.status === 400 && body.code === 'api.invalidChatId' && body.error === t(locale, 'api.invalidChatId'),
        JSON.stringify(body)
      );

      res = await chatRoute.GET(makeReq('https://example.test/api/admin/chats/-98999', { locale, cookie: admin }), params(-98999));
      body = await res.json();
      check(
        `chat GET ${locale}: chat not found localized`,
        res.status === 404 && body.code === 'api.chatNotFound' && body.error === t(locale, 'api.chatNotFound'),
        JSON.stringify(body)
      );

      res = await chatRoute.PUT(makeReq(`https://example.test/api/admin/chats/${chatId}`, {
        method: 'PUT', locale, cookie: admin, body: 'not-json',
      }), params(chatId));
      body = await res.json();
      check(
        `chat PUT ${locale}: expectedSettingsJson localized`,
        res.status === 400 && body.code === 'api.expectedSettingsJson' &&
          body.error === t(locale, 'api.expectedSettingsJson'),
        JSON.stringify(body)
      );

      await store.kvDel(`member:${chatId}:456`);
      await withApi(mockApi, async () => {
        const r = await chatRoute.GET(makeReq(`https://example.test/api/admin/chats/${chatId}`, { locale, cookie: member }), params(chatId));
        const b = await r.json();
        check(
          `chat GET ${locale}: access denied localized`,
          r.status === 403 && b.code === 'api.chatAccessDenied' && b.error === t(locale, 'api.chatAccessDenied'),
          JSON.stringify(b)
        );
      });

      await store.kvDel(`member:${chatId}:456`);
      await withApi({ getChatMember: async () => { throw new Error('telegram down'); } }, async () => {
        const r = await chatRoute.GET(makeReq(`https://example.test/api/admin/chats/${chatId}`, { locale, cookie: member }), params(chatId));
        const b = await r.json();
        check(
          `chat GET ${locale}: unknown access localized with ACCESS_UNKNOWN`,
          r.status === 503 && b.code === 'ACCESS_UNKNOWN' && b.error === t(locale, 'api.accessUnknown'),
          JSON.stringify(b)
        );
      });

      res = await chatRoute.DELETE(makeReq(`https://example.test/api/admin/chats/${chatId}`, {
        method: 'DELETE', locale, cookie: member,
      }), params(chatId));
      body = await res.json();
      check(
        `chat DELETE ${locale}: non-global forbidden localized`,
        res.status === 403 && body.code === 'api.deleteChatForbidden' &&
          body.error === t(locale, 'api.deleteChatForbidden'),
        JSON.stringify(body)
      );

      res = await chatRoute.DELETE(makeReq('https://example.test/api/admin/chats/bad', {
        method: 'DELETE', locale, cookie: admin,
      }), params('bad'));
      body = await res.json();
      check(
        `chat DELETE ${locale}: invalid id localized`,
        res.status === 400 && body.code === 'api.invalidChatId' && body.error === t(locale, 'api.invalidChatId'),
        JSON.stringify(body)
      );

      res = await chatRoute.DELETE(makeReq('https://example.test/api/admin/chats/-98999', {
        method: 'DELETE', locale, cookie: admin,
      }), params(-98999));
      body = await res.json();
      check(
        `chat DELETE ${locale}: missing chat localized`,
        res.status === 404 && body.code === 'api.chatNotFound' && body.error === t(locale, 'api.chatNotFound'),
        JSON.stringify(body)
      );
    }
  } finally {
    await chatdata.removeChat(chatId).catch(() => {});
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: /api/auth/login, telegram and me localized in en/ru/es', async () => {
  const env = snapshotEnv();
  const login = (locale, body, ip = '10.30.40.60') =>
    loginRoute.POST(makeReq('https://example.test/api/auth/login', { method: 'POST', locale, body, ip }));

  try {
    // LOGIN: пароль не настроен — setup-вариант.
    {
      const saved = snapshotEnv();
      delete process.env.ADMIN_PASSWORD;
      delete process.env.ADMIN_IDS;
      delete process.env.ADMIN_ID;
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      await store.kvDel('app:config');
      try {
        for (const locale of LOCALES) {
          const res = await login(locale, { password: 'x' });
          const body = await res.json();
          check(
            `login ${locale}: password not configured (setup) localized`,
            res.status === 503 && body.code === 'api.auth.passwordLoginNotConfiguredSetup' &&
              body.error === t(locale, 'api.auth.passwordLoginNotConfiguredSetup'),
            JSON.stringify(body)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // LOGIN: пароль не настроен, но Telegram-вход настроен.
    {
      const saved = snapshotEnv();
      delete process.env.ADMIN_PASSWORD;
      process.env.ADMIN_IDS = '123456';
      process.env.BOT_TOKEN = '123:test';
      delete process.env.TELEGRAM_BOT_TOKEN;
      await store.kvDel('app:config');
      try {
        for (const locale of LOCALES) {
          const res = await login(locale, { password: 'x' });
          const body = await res.json();
          check(
            `login ${locale}: password not configured (telegram) localized`,
            res.status === 503 && body.code === 'api.auth.passwordLoginNotConfiguredTelegram' &&
              body.error === t(locale, 'api.auth.passwordLoginNotConfiguredTelegram'),
            JSON.stringify(body)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // LOGIN: неверный пароль и слишком много попыток.
    {
      const saved = snapshotEnv();
      process.env.ADMIN_PASSWORD = 'secretpass123';
      delete process.env.ADMIN_IDS;
      await store.kvDel('app:config');
      try {
        for (const locale of LOCALES) {
          const ip = '10.30.40.61';
          await clearRateLimit(`loginfail:${ip}`);
          const res = await login(locale, { password: 'wrong' }, ip);
          const body = await res.json();
          check(
            `login ${locale}: wrong password localized`,
            res.status === 401 && body.code === 'api.auth.wrongPassword' &&
              body.error === t(locale, 'api.auth.wrongPassword'),
            JSON.stringify(body)
          );
        }
        const blockedIp = '10.30.40.62';
        await clearRateLimit(`loginfail:${blockedIp}`);
        for (let i = 0; i < 10; i++) await hitRateLimit(`loginfail:${blockedIp}`, 600);
        try {
          for (const locale of LOCALES) {
            const res = await login(locale, { password: 'secretpass123' }, blockedIp);
            const body = await res.json();
            check(
              `login ${locale}: too many fails localized 429`,
              res.status === 429 && body.code === 'api.auth.tooManyFails' &&
                body.error === t(locale, 'api.auth.tooManyFails'),
              JSON.stringify(body)
            );
          }
        } finally {
          await clearRateLimit(`loginfail:${blockedIp}`);
        }

        // TELEGRAM route: initData required / token not configured / validation failed.
        for (const locale of LOCALES) {
          let res = await telegramRoute.POST(makeReq('https://example.test/api/auth/telegram', {
            method: 'POST', locale, body: {},
          }));
          let body = await res.json();
          check(
            `telegram ${locale}: initData required localized`,
            res.status === 400 && body.code === 'api.auth.telegramInitDataRequired' &&
              body.error === t(locale, 'api.auth.telegramInitDataRequired'),
            JSON.stringify(body)
          );

          const savedTok = snapshotEnv();
          delete process.env.BOT_TOKEN;
          delete process.env.TELEGRAM_BOT_TOKEN;
          try {
            res = await telegramRoute.POST(makeReq('https://example.test/api/auth/telegram', {
              method: 'POST', locale, body: { initData: 'abc' },
            }));
            body = await res.json();
            check(
              `telegram ${locale}: token not configured localized`,
              res.status === 503 && body.code === 'api.auth.tokenNotConfigured' &&
                body.error === t(locale, 'api.auth.tokenNotConfigured'),
              JSON.stringify(body)
            );
          } finally {
            restoreEnv(savedTok);
          }

          process.env.BOT_TOKEN = '123:test';
          res = await telegramRoute.POST(makeReq('https://example.test/api/auth/telegram', {
            method: 'POST', locale, body: { initData: 'invalid-data' },
          }));
          body = await res.json();
          check(
            `telegram ${locale}: validation failed localized`,
            res.status === 401 && body.code === 'api.auth.telegramValidationFailed' &&
              body.error === t(locale, 'api.auth.telegramValidationFailed'),
            JSON.stringify(body)
          );
        }

        // ME: setupRequired и unauthorized.
        const savedMe = snapshotEnv();
        delete process.env.ADMIN_PASSWORD;
        delete process.env.ADMIN_IDS;
        delete process.env.ADMIN_ID;
        delete process.env.BOT_TOKEN;
        delete process.env.TELEGRAM_BOT_TOKEN;
        await store.kvDel('app:config');
        try {
          for (const locale of LOCALES) {
            let res = await meRoute.GET(makeReq('https://example.test/api/auth/me', { locale }));
            let body = await res.json();
            check(
              `me ${locale}: setupRequired localized 401`,
              res.status === 401 && body.code === 'api.me.setupRequired' &&
                body.error === t(locale, 'api.me.setupRequired') &&
                body.setupRequired === true && body.setupCodeRequired === true &&
                body.setupCodeConfigured === true && body.passwordConfigured === false,
              JSON.stringify(body)
            );

            process.env.ADMIN_PASSWORD = 'secretpass123';
            res = await meRoute.GET(makeReq('https://example.test/api/auth/me', { locale }));
            body = await res.json();
            check(
              `me ${locale}: unauthorized localized 401 with setupRequired false`,
              res.status === 401 && body.code === 'api.unauthorized' &&
                body.error === t(locale, 'api.unauthorized') &&
                body.setupRequired === false && body.passwordConfigured === true,
              JSON.stringify(body)
            );
            delete process.env.ADMIN_PASSWORD;
          }
        } finally {
          restoreEnv(savedMe);
        }
      } finally {
        restoreEnv(saved);
      }
    }
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: /api/admin/ads codes, localized errors and validation contract in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  process.env.BOT_TOKEN = '123:test';
  delete process.env.ADMIN_PASSWORD;
  const chatId = -9860;
  await chatdata.saveChatInfo({ id: chatId, title: 'Ads Route Chat', type: 'supergroup' }, { active: true });
  const admin = cookieFor(123456);
  const member = cookieFor(789);
  const req = (method, locale, { body, cookie = admin, url = 'https://example.test/api/admin/ads' } = {}) =>
    makeReq(url, { method, locale, cookie, body });

  try {
    for (const locale of LOCALES) {
      let res = await adsRoute.GET(req('GET', locale, { cookie: '' }));
      let body = await res.json();
      check(
        `ads route ${locale}: unauthenticated localized`,
        res.status === 401 && body.code === 'api.unauthorized' && body.error === t(locale, 'api.unauthorized'),
        JSON.stringify(body)
      );

      res = await adsRoute.GET(req('GET', locale, { cookie: member }));
      body = await res.json();
      check(
        `ads route ${locale}: non-global forbidden localized`,
        res.status === 403 && body.code === 'api.adsGlobalOnly' && body.error === t(locale, 'api.adsGlobalOnly'),
        JSON.stringify(body)
      );

      res = await adsRoute.GET(req('GET', locale));
      body = await res.json();
      check(
        `ads route ${locale}: missing chatId localized`,
        res.status === 400 && body.code === 'api.chatIdRequired' && body.error === t(locale, 'api.chatIdRequired'),
        JSON.stringify(body)
      );

      res = await adsRoute.GET(req('GET', locale, { url: 'https://example.test/api/admin/ads?chatId=-98999' }));
      body = await res.json();
      check(
        `ads route ${locale}: unknown chat localized`,
        res.status === 404 && body.code === 'api.chatNotFound' && body.error === t(locale, 'api.chatNotFound'),
        JSON.stringify(body)
      );

      res = await adsRoute.POST(req('POST', locale, { body: 'not-json' }));
      body = await res.json();
      check(
        `ads route ${locale}: invalid JSON localized`,
        res.status === 400 && body.code === 'api.expectedJson' && body.error === t(locale, 'api.expectedJson'),
        JSON.stringify(body)
      );

      res = await adsRoute.POST(req('POST', locale, { body: { text: 'hi' } }));
      body = await res.json();
      check(
        `ads route ${locale}: missing chatId on POST localized`,
        res.status === 400 && body.code === 'api.chatIdRequired' && body.error === t(locale, 'api.chatIdRequired'),
        JSON.stringify(body)
      );

      res = await adsRoute.POST(req('POST', locale, { body: { chatId: -98999, text: 'hi' } }));
      body = await res.json();
      check(
        `ads route ${locale}: unknown chat on POST localized`,
        res.status === 404 && body.code === 'api.chatNotFound' && body.error === t(locale, 'api.chatNotFound'),
        JSON.stringify(body)
      );

      // Контракт валидации: code=validationFailed, errors[] с кодами, error с локализованными деталями.
      const validationBody = { chatId, text: '', photoUrl: 'ftp://bad' };
      res = await adsRoute.POST(req('POST', locale, { body: validationBody }));
      body = await res.json();
      const details = `${t(locale, 'api.ads.textRequired')} ${t(locale, 'api.ads.photoInvalid')}`;
      check(
        `ads route ${locale}: validation error contract (code + errors[] + localized details)`,
        res.status === 400 && body.code === 'api.ads.validationFailed' &&
          Array.isArray(body.errors) &&
          body.errors.includes('api.ads.textRequired') && body.errors.includes('api.ads.photoInvalid') &&
          body.error === t(locale, 'api.ads.validationFailed', { details }),
        JSON.stringify(body)
      );

      res = await adsRoute.PUT(req('PUT', locale, { body: { chatId, text: 'Updated', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } } }));
      body = await res.json();
      check(
        `ads route ${locale}: missing post id localized`,
        res.status === 400 && body.code === 'api.chatOrPostIdRequired' && body.error === t(locale, 'api.chatOrPostIdRequired'),
        JSON.stringify(body)
      );

      res = await adsRoute.PUT(req('PUT', locale, {
        body: { chatId, id: 'nope', text: 'Updated', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
      }));
      body = await res.json();
      check(
        `ads route ${locale}: PUT postNotFound localized`,
        res.status === 404 && body.code === 'api.postNotFound' && body.error === t(locale, 'api.postNotFound'),
        JSON.stringify(body)
      );

      res = await adsRoute.DELETE(req('DELETE', locale));
      body = await res.json();
      check(
        `ads route ${locale}: DELETE missing params localized`,
        res.status === 400 && body.code === 'api.chatOrPostIdRequired' && body.error === t(locale, 'api.chatOrPostIdRequired'),
        JSON.stringify(body)
      );

      res = await adsRoute.DELETE(req('DELETE', locale, { url: `https://example.test/api/admin/ads?chatId=${chatId}&id=nope` }));
      body = await res.json();
      check(
        `ads route ${locale}: DELETE postNotFound localized`,
        res.status === 404 && body.code === 'api.postNotFound' && body.error === t(locale, 'api.postNotFound'),
        JSON.stringify(body)
      );
    }
  } finally {
    await chatdata.removeChat(chatId).catch(() => {});
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: cron endpoints normalized codes and localized in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.SETUP_SECRET = 'setup_12345678';
  process.env.ADMIN_IDS = '123456';
  delete process.env.BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');
  const admin = cookieFor(123456);
  const member = cookieFor(456);

  try {
    for (const locale of LOCALES) {
      let res = await cronRoute.POST(makeReq('https://example.test/api/cron', { method: 'POST', locale }));
      let body = await res.json();
      check(
        `cron ${locale}: forbidden without secret localized`,
        res.status === 403 && body.code === 'api.forbidden' && body.error === t(locale, 'api.forbidden'),
        JSON.stringify(body)
      );

      res = await cronAdsRoute.POST(makeReq('https://example.test/api/cron/ads', { method: 'POST', locale, body: {} }));
      body = await res.json();
      check(
        `cron/ads ${locale}: forbidden without secret localized`,
        res.status === 403 && body.code === 'api.forbidden' && body.error === t(locale, 'api.forbidden'),
        JSON.stringify(body)
      );

      // Авторизованный cron/ads без токена: getApi бросает -> код api.cron.runFailed.
      res = await cronAdsRoute.POST(makeReq('https://example.test/api/cron/ads?secret=setup_12345678', { method: 'POST', locale, body: {} }));
      body = await res.json();
      check(
        `cron/ads ${locale}: run failure localized 500`,
        res.status === 500 && body.code === 'api.cron.runFailed' && body.error === t(locale, 'api.cron.runFailed'),
        JSON.stringify(body)
      );

      res = await systemCronRoute.GET(makeReq('https://example.test/api/admin/system/cron', { locale }));
      body = await res.json();
      check(
        `admin system/cron ${locale}: unauthorized localized`,
        res.status === 401 && body.code === 'api.unauthorized' && body.error === t(locale, 'api.unauthorized'),
        JSON.stringify(body)
      );

      res = await systemCronRoute.GET(makeReq('https://example.test/api/admin/system/cron', { locale, cookie: member }));
      body = await res.json();
      check(
        `admin system/cron ${locale}: non-global forbidden localized`,
        res.status === 403 && body.code === 'api.globalOnly' && body.error === t(locale, 'api.globalOnly'),
        JSON.stringify(body)
      );

      res = await systemCronRoute.GET(makeReq('https://example.test/api/admin/system/cron', { locale, cookie: admin }));
      body = await res.json();
      check(
        `admin system/cron ${locale}: authorized returns cron status`,
        res.status === 200 && body.ok === true && 'cron' in body && typeof body.serverNow === 'number',
        JSON.stringify(body)
      );
    }
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors more: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL MORE API ROUTE ERROR TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
