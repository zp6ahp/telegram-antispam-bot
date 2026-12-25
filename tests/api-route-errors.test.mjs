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
  'TELEGRAM_WEBHOOK_SECRET',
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

const store = await import(lib('store.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const { t } = await import(lib('i18n/index.js'));
const { validateSetupInput } = await import(lib('setup/validation.js'));
const { buildSystemPatch } = await import(lib('system-service/patch.js'));
const { sendAdNow } = await import(lib('ads/manual-send.js'));
const { createAd, getAds, saveAds, normalizeAdInput } = await import(lib('ads.js'));
const { clearRateLimit } = await import(lib('rate-limit.js'));
const { apiError } = await import(lib('api-response.js'));
const setupInitRoute = await import(app('api/setup/init/route.js'));
const systemHandlers = await import(app('api/admin/system/handlers.js'));
const webhookRoute = await import(app('api/admin/system/webhook/route.js'));
const adsSendRoute = await import(app('api/admin/ads/send/route.js'));

const LOCALES = ['en', 'ru', 'es'];
let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

function makeReq(url, { locale = 'en', cookie = '', body, method = 'GET', ip = '10.20.30.40' } = {}) {
  const headers = { 'x-asb-locale': locale, 'x-forwarded-for': ip };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}

const adminCookie = (uid = 123456, via = 'telegram') =>
  serializeSessionCookie(makeSession({ uid, name: 'Admin', via, authVersion: 1 })).split(';')[0];

const jsonFetch = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

const withFetch = async (impl, fn) => {
  const prev = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = prev;
  }
};

test('route errors: POST /api/setup/init translates service codes in en/ru/es', async () => {
  const env = snapshotEnv();
  delete process.env.ADMIN_IDS;
  delete process.env.ADMIN_ID;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  process.env.SETUP_SECRET = 'setup_12345678';
  delete process.env.FIRST_RUN_PASSWORD;
  delete process.env.FIRST_RUN_PIN;
  delete process.env.CRON_SECRET;
  await store.kvDel('app:config');

  const post = (locale, body, ip = '10.20.30.41') =>
    setupInitRoute.POST(makeReq('https://example.test/api/setup/init', {
      method: 'POST', locale, body, ip,
    }));

  try {
    // Сервис возвращает код, граница API переводит его.
    const service = await validateSetupInput({
      setupCode: 'setup_12345678', password: 'short', adminIds: '',
    });
    check('setup/init service: validation returns code', service.ok === false && service.code === 'api.setup.passwordShort', JSON.stringify(service));

    for (const locale of LOCALES) {
      await clearRateLimit('setuprate:10.20.30.42');
      let res = await post(locale, 'not-json', '10.20.30.42');
      let body = await res.json();
      check(`setup/init ${locale}: invalid JSON localized`, res.status === 400 && body.code === 'api.expectedJson' && body.error === t(locale, 'api.expectedJson'), JSON.stringify(body));

      await clearRateLimit('setuprate:10.20.30.42');
      res = await post(locale, { setupCode: 'wrong', password: 'password123', adminIds: '' }, '10.20.30.42');
      body = await res.json();
      check(`setup/init ${locale}: wrong setup code localized`, res.status === 403 && body.code === 'api.setup.invalidCode' && body.error === t(locale, 'api.setup.invalidCode'), JSON.stringify(body));

      await clearRateLimit('setuprate:10.20.30.42');
      res = await post(locale, { setupCode: 'setup_12345678', password: 'short', adminIds: '' }, '10.20.30.42');
      body = await res.json();
      check(`setup/init ${locale}: password error matches service code`, res.status === 400 && body.code === service.code && body.error === t(locale, service.code), JSON.stringify(body));

      await clearRateLimit('setuprate:10.20.30.42');
      res = await post(locale, { setupCode: 'setup_12345678', password: 'password123', adminIds: 'abc' }, '10.20.30.42');
      body = await res.json();
      check(
        `setup/init ${locale}: admin ID code localized with params`,
        res.status === 400 && body.code === 'api.admin.invalidId' && body.error === t(locale, 'api.admin.invalidId', { item: 'abc' }),
        JSON.stringify(body)
      );

      await clearRateLimit('setuprate:10.20.30.42');
      res = await post(locale, {
        setupCode: 'setup_12345678', password: 'password123', adminIds: '', botToken: 'bad',
      }, '10.20.30.42');
      body = await res.json();
      check(
        `setup/init ${locale}: token format code localized`,
        res.status === 400 && body.code === 'api.webhook.tokenFormatExpected' && body.error === t(locale, 'api.webhook.tokenFormatExpected'),
        JSON.stringify(body)
      );
    }

    // Ошибка Telegram при проверке токена (params.desc) переводится на границе.
    const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
    await withFetch(async () => jsonFetch({ ok: false, description: 'Unauthorized' }), async () => {
      for (const locale of LOCALES) {
        await clearRateLimit('setuprate:10.20.30.42');
        const res = await post(locale, {
          setupCode: 'setup_12345678', password: 'password123', adminIds: '', botToken: goodToken,
        }, '10.20.30.42');
        const body = await res.json();
        check(
          `setup/init ${locale}: rejected token localized with desc`,
          res.status === 400 && body.code === 'api.webhook.tokenRejected' &&
            body.error === t(locale, 'api.webhook.tokenRejected', { desc: 'Unauthorized' }),
          JSON.stringify(body)
        );
      }
    });

    // Успешная настройка без токена: webhookResult тоже локализуется на границе.
    for (const locale of LOCALES) {
      await store.kvDel('app:config');
      await clearRateLimit('setuprate:10.20.30.43');
      let res = await post(locale, {
        setupCode: 'setup_12345678', password: 'password123', adminIds: '123456',
      }, '10.20.30.43');
      let body = await res.json();
      const expected = t(locale, 'api.setup.tokenMissing');
      check(
        `setup/init ${locale}: success localizes webhookResult and role`,
        res.status === 200 && body.ok === true && body.webhookResult?.ok === false &&
          body.webhookResult?.skipped === true && body.webhookResult?.message === expected &&
          !('code' in body.webhookResult) &&
          body.user?.name === t(locale, 'api.roleAdmin'),
        JSON.stringify(body).slice(0, 300)
      );

      await clearRateLimit('setuprate:10.20.30.43');
      res = await post(locale, {
        setupCode: 'setup_12345678', password: 'password123', adminIds: '123456',
      }, '10.20.30.43');
      body = await res.json();
      check(
        `setup/init ${locale}: already configured localized`,
        res.status === 409 && body.code === 'api.setup.alreadyDone' && body.error === t(locale, 'api.setup.alreadyDone'),
        JSON.stringify(body)
      );
    }
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: /api/admin/system handlers localize codes in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  process.env.BOT_TOKEN = '123:test';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');
  const cookie = adminCookie();

  try {
    // GET: статус вебхука без токена (код api.webhook.tokenNotSet).
    {
      const saved = snapshotEnv();
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      try {
        for (const locale of LOCALES) {
          const res = await systemHandlers.handleSystemGet(makeReq('https://example.test/api/admin/system', { locale, cookie }));
          const body = await res.json();
          const webhook = body.system?.webhook;
          check(
            `system GET ${locale}: tokenNotSet localized`,
            res.status === 200 && webhook?.ok === false && webhook?.reason === 'no_token' &&
              webhook?.message === t(locale, 'api.webhook.tokenNotSet') && !('code' in webhook),
            JSON.stringify(webhook)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // GET: ошибка Telegram API (api.webhook.apiError с params.desc).
    await withFetch(async () => jsonFetch({ ok: false, description: 'Unauthorized' }), async () => {
      for (const locale of LOCALES) {
        const res = await systemHandlers.handleSystemGet(makeReq('https://example.test/api/admin/system', { locale, cookie }));
        const body = await res.json();
        const webhook = body.system?.webhook;
        check(
          `system GET ${locale}: apiError localized with desc`,
          res.status === 200 && webhook?.ok === false && webhook?.reason === 'api_error' &&
            webhook?.message === t(locale, 'api.webhook.apiError', { desc: 'Unauthorized' }) &&
            !('code' in webhook),
          JSON.stringify(webhook)
        );
      }
    });

    // PUT: ошибка JSON и ошибки валидации из buildSystemPatch.
    const servicePatch = await buildSystemPatch({ appUrl: 'ftp://bad' });
    check('system patch service: returns code', servicePatch.ok === false && servicePatch.code === 'api.system.invalidAppUrl', JSON.stringify(servicePatch));
    for (const locale of LOCALES) {
      let res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale, cookie, body: 'not-json',
      }));
      let body = await res.json();
      check(`system PUT ${locale}: expectedJson localized`, res.status === 400 && body.code === 'api.expectedJson' && body.error === t(locale, 'api.expectedJson'), JSON.stringify(body));

      res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale, cookie, body: { appUrl: 'ftp://bad' },
      }));
      body = await res.json();
      check(
        `system PUT ${locale}: invalid appUrl matches service code`,
        res.status === 400 && body.code === servicePatch.code && body.error === t(locale, servicePatch.code),
        JSON.stringify(body)
      );

      res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale, cookie, body: { adminIds: 'bad' },
      }));
      body = await res.json();
      check(
        `system PUT ${locale}: invalid adminIds localized with params`,
        res.status === 400 && body.error === t(locale, 'api.admin.invalidId', { item: 'bad' }),
        JSON.stringify(body)
      );
    }

    // PUT: код updateSystemConfig (api.system.secretsUnreadable).
    await store.setJSON('app:config', {
      version: 1, updatedAt: 1, adminIds: [123456], adminIdsConfigured: true, authVersion: 1,
      secrets: { v: 1, iv: 'x', tag: 'x', data: 'x' },
    });
    for (const locale of LOCALES) {
      const res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale, cookie, body: { appUrl: 'https://new.example', skipWebhook: true },
      }));
      const body = await res.json();
      check(
        `system PUT ${locale}: secretsUnreadable localized`,
        res.status === 400 && body.code === 'api.system.secretsUnreadable' && body.error === t(locale, 'api.system.secretsUnreadable'),
        JSON.stringify(body)
      );
    }
    await store.kvDel('app:config');

    // PUT: сохранение с не-HTTPS URL — код применяется к webhookResult и system.webhook.
    for (const locale of LOCALES) {
      const res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale, cookie, body: { appUrl: 'http://insecure.example', skipWebhook: false },
      }));
      const body = await res.json();
      const expected = t(locale, 'api.webhook.appUrlHttps');
      check(
        `system PUT ${locale}: webhook appUrlHttps localized in result and status`,
        res.status === 200 && body.ok === true &&
          body.webhookResult?.ok === false && body.webhookResult?.skipped === true &&
          body.webhookResult?.message === expected && !('code' in body.webhookResult) &&
          body.system?.webhook?.ok === false && body.system.webhook?.message === expected &&
          !('code' in body.system.webhook),
        JSON.stringify({ webhookResult: body.webhookResult, webhook: body.system?.webhook }).slice(0, 300)
      );
    }

    // PUT: skipWebhook=true — вебхук не применяется, возвращается только статус.
    await withFetch(async () => jsonFetch({
      ok: true, result: { url: 'https://skip.example/api/webhook', pending_update_count: 0, allowed_updates: ['message'] },
    }), async () => {
      const res = await systemHandlers.handleSystemPut(makeReq('https://example.test/api/admin/system', {
        method: 'PUT', locale: 'es', cookie, body: { appUrl: 'https://skip.example', skipWebhook: true },
      }));
      const body = await res.json();
      check(
        'system PUT: skipWebhook skips apply and returns status',
        res.status === 200 && body.ok === true && body.webhookResult === null &&
          body.system?.webhook?.ok === true,
        JSON.stringify(body).slice(0, 300)
      );
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: POST /api/admin/system/webhook localizes AppError codes in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  delete process.env.ADMIN_PASSWORD;
  await store.kvDel('app:config');
  const cookie = adminCookie();

  const post = (locale) => webhookRoute.POST(makeReq('https://example.test/api/admin/system/webhook', {
    method: 'POST', locale, cookie, body: {},
  }));

  try {
    // Нет токена.
    {
      const saved = snapshotEnv();
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      process.env.APP_URL = 'https://asb.example.vercel.app';
      process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
      delete process.env.FIRST_RUN_PASSWORD;
      process.env.SETUP_SECRET = 'setup_12345678';
      try {
        for (const locale of LOCALES) {
          const res = await post(locale);
          const body = await res.json();
          const expected = t(locale, 'api.webhook.tokenMissing');
          check(
            `webhook route ${locale}: tokenMissing localized`,
            res.status === 400 && body.ok === false && body.code === 'api.webhook.tokenMissing' && body.error === expected &&
              body.webhookResult?.message === expected &&
              body.system?.webhook?.message === t(locale, 'api.webhook.tokenNotSet'),
            JSON.stringify(body).slice(0, 300)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // Нет APP_URL.
    {
      const saved = snapshotEnv();
      process.env.BOT_TOKEN = '123:test';
      delete process.env.TELEGRAM_BOT_TOKEN;
      delete process.env.APP_URL;
      delete process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.VERCEL_URL;
      delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
      process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
      try {
        for (const locale of LOCALES) {
          const res = await post(locale);
          const body = await res.json();
          check(
            `webhook route ${locale}: appUrlMissing localized`,
            res.status === 400 && body.code === 'api.webhook.appUrlMissing' && body.error === t(locale, 'api.webhook.appUrlMissing') &&
              body.webhookResult?.message === t(locale, 'api.webhook.appUrlMissing'),
            JSON.stringify(body).slice(0, 300)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // Не-HTTPS URL.
    {
      const saved = snapshotEnv();
      process.env.BOT_TOKEN = '123:test';
      process.env.APP_URL = 'http://insecure.example';
      process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
      try {
        for (const locale of LOCALES) {
          const res = await post(locale);
          const body = await res.json();
          check(
            `webhook route ${locale}: appUrlHttps localized`,
            res.status === 400 && body.code === 'api.webhook.appUrlHttps' && body.error === t(locale, 'api.webhook.appUrlHttps'),
            JSON.stringify(body).slice(0, 300)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // Нет секрета вебхука.
    {
      const saved = snapshotEnv();
      process.env.BOT_TOKEN = '123:test';
      process.env.APP_URL = 'https://asb.example.vercel.app';
      delete process.env.TELEGRAM_WEBHOOK_SECRET;
      try {
        for (const locale of LOCALES) {
          const res = await post(locale);
          const body = await res.json();
          check(
            `webhook route ${locale}: secretMissing localized`,
            res.status === 400 && body.code === 'api.webhook.secretMissing' && body.error === t(locale, 'api.webhook.secretMissing'),
            JSON.stringify(body).slice(0, 300)
          );
        }
      } finally {
        restoreEnv(saved);
      }
    }

    // Ошибка Telegram API: сообщение обезличено, токен и URL не утекают.
    {
      const prevApi = globalThis.__asbApi;
      const prevToken = globalThis.__asbApiToken;
      process.env.BOT_TOKEN = '123:test';
      process.env.APP_URL = 'https://asb.example.vercel.app';
      process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
      globalThis.__asbApi = {
        setWebhook: async () => { throw new Error('bad https://api.telegram.org/bot123:test/setWebhook'); },
      };
      globalThis.__asbApiToken = '123:test';
      try {
        await withFetch(async () => jsonFetch({
          ok: true, result: { url: '', pending_update_count: 0, allowed_updates: ['message'] },
        }), async () => {
          const res = await post('es');
          const body = await res.json();
          check(
            'webhook route: Telegram error sanitized and localized response shape',
            res.status === 400 && body.ok === false && body.code === 'api.webhook.apiError' &&
              !String(body.error).includes('123:test') && !/api\.telegram\.org/.test(String(body.error)) &&
              body.webhookResult?.ok === false && body.webhookResult?.code === 'api.webhook.apiError' &&
              body.webhookResult?.message === body.error,
            JSON.stringify(body).slice(0, 300)
          );
        });
      } finally {
        globalThis.__asbApi = prevApi;
        globalThis.__asbApiToken = prevToken;
        if (prevApi === undefined) delete globalThis.__asbApi;
        if (prevToken === undefined) delete globalThis.__asbApiToken;
      }
    }

    // Успешное применение вебхука.
    {
      const prevApi = globalThis.__asbApi;
      const prevToken = globalThis.__asbApiToken;
      process.env.BOT_TOKEN = '123:test';
      process.env.APP_URL = 'https://asb.example.vercel.app';
      process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
      globalThis.__asbApi = {
        setWebhook: async () => true,
        setMyCommands: async () => true,
        getWebhookInfo: async () => ({
          url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0,
          last_error_date: null, last_error_message: null, allowed_updates: ['message'],
        }),
      };
      globalThis.__asbApiToken = '123:test';
      try {
        await withFetch(async () => jsonFetch({
          ok: true, result: {
            url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0,
            last_error_date: null, last_error_message: null, allowed_updates: ['message'],
          },
        }), async () => {
          const res = await post('en');
          const body = await res.json();
          check(
            'webhook route: success returns ok and connected status',
            res.status === 200 && body.ok === true && body.error === undefined &&
              body.webhookResult?.ok === true && body.system?.webhook?.ok === true &&
              body.system?.webhook?.connected === true,
            JSON.stringify(body).slice(0, 300)
          );
        });
      } finally {
        globalThis.__asbApi = prevApi;
        globalThis.__asbApiToken = prevToken;
        if (prevApi === undefined) delete globalThis.__asbApi;
        if (prevToken === undefined) delete globalThis.__asbApiToken;
      }
    }
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('route errors: POST /api/admin/ads/send translates service codes in en/ru/es', async () => {
  const env = snapshotEnv();
  process.env.ADMIN_IDS = '123456';
  process.env.BOT_TOKEN = '123:test';
  delete process.env.ADMIN_PASSWORD;
  const prevApi = globalThis.__asbApi;
  const prevToken = globalThis.__asbApiToken;
  const mockApi = { sendMessage: async () => ({ message_id: 1 }) };
  globalThis.__asbApi = mockApi;
  globalThis.__asbApiToken = '123:test';
  const cookie = adminCookie();
  const nonGlobalCookie = adminCookie(999);

  const post = (locale, body, ck = cookie) => adsSendRoute.POST(makeReq('https://example.test/api/admin/ads/send', {
    method: 'POST', locale, cookie: ck, body,
  }));

  try {
    // 401/403 локализуются на границе.
    for (const locale of LOCALES) {
      let res = await adsSendRoute.POST(makeReq('https://example.test/api/admin/ads/send', {
        method: 'POST', locale, body: {},
      }));
      let body = await res.json();
      check(
        `ads send ${locale}: unauthenticated 401 localized`,
        res.status === 401 && body.code === 'api.unauthorized' && body.error === t(locale, 'api.unauthorized'),
        JSON.stringify(body)
      );

      res = await post(locale, {}, nonGlobalCookie);
      body = await res.json();
      check(
        `ads send ${locale}: non-global 403 localized`,
        res.status === 403 && body.code === 'api.adsGlobalOnly' && body.error === t(locale, 'api.adsGlobalOnly'),
        JSON.stringify(body)
      );

      res = await post(locale, { chatId: '', id: '' });
      body = await res.json();
      check(
        `ads send ${locale}: missing ids localized`,
        res.status === 400 && body.code === 'api.chatOrPostIdRequired' && body.error === t(locale, 'api.chatOrPostIdRequired'),
        JSON.stringify(body)
      );
    }

    // Сервис возвращает код api.postNotFound, маршрут переводит его.
    const missingChat = '-100777';
    const direct = await sendAdNow(mockApi, missingChat, 'missing');
    check('ads send service: missing post returns code', direct.ok === false && direct.code === 'api.postNotFound', JSON.stringify(direct));
    for (const locale of LOCALES) {
      const res = await post(locale, { chatId: missingChat, id: 'missing' });
      const body = await res.json();
      check(
        `ads send ${locale}: postNotFound matches service code`,
        res.status === 400 && body.code === direct.code && body.error === t(locale, direct.code) && body.ad === undefined,
        JSON.stringify(body)
      );
    }

    // Код api.ads.manualPending -> 409 и локализованное сообщение.
    const pendingChat = '-100778';
    const created = await createAd(pendingChat, {
      ...normalizeAdInput({
        name: 'Pending', text: 'Pending post',
        schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
      }).fields,
    });
    const ads = await getAds(pendingChat);
    const idx = ads.findIndex((a) => a.id === created.id);
    ads[idx].manualInFlight = { idempotencyKey: '', startedAt: Date.now() };
    await saveAds(pendingChat, ads);
    const directPending = await sendAdNow(mockApi, pendingChat, created.id);
    check('ads send service: pending manual send returns code', directPending.ok === false && directPending.pending === true && directPending.code === 'api.ads.manualPending', JSON.stringify(directPending));
    for (const locale of LOCALES) {
      const res = await post(locale, { chatId: pendingChat, id: created.id });
      const body = await res.json();
      check(
        `ads send ${locale}: manualPending localized with 409`,
        res.status === 409 && body.code === directPending.code && body.error === t(locale, directPending.code) &&
          body.ad?.id === created.id,
        JSON.stringify(body).slice(0, 300)
      );
    }
  } finally {
    globalThis.__asbApi = prevApi;
    globalThis.__asbApiToken = prevToken;
    if (prevApi === undefined) delete globalThis.__asbApi;
    if (prevToken === undefined) delete globalThis.__asbApiToken;
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('apiError helper: localizes code with params, status, extra and no-store header', async () => {
  for (const locale of LOCALES) {
    const res = apiError(locale, 'api.admin.invalidId', { item: 'x1' }, 422, { field: 'adminIds' });
    const body = await res.json();
    check(
      `apiError ${locale}: localized error, code, params, status and extra`,
      res.status === 422 && res.headers.get('cache-control') === 'no-store' &&
        body.ok === false && body.code === 'api.admin.invalidId' &&
        body.error === t(locale, 'api.admin.invalidId', { item: 'x1' }) &&
        body.field === 'adminIds' && !('params' in body),
      JSON.stringify({ status: res.status, body })
    );
  }
  const noParams = apiError('en', 'api.expectedJson');
  const noParamsBody = await noParams.json();
  check(
    'apiError: defaults to status 400 and omits empty params',
    noParams.status === 400 && noParamsBody.code === 'api.expectedJson' &&
      noParamsBody.error === t('en', 'api.expectedJson'),
    JSON.stringify(noParamsBody)
  );
});

test('route errors: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL API ROUTE ERROR TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
