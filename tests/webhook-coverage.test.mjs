import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

const ENV_KEYS = [
  'BOT_TOKEN', 'TELEGRAM_BOT_TOKEN', 'APP_URL', 'NEXT_PUBLIC_APP_URL',
  'VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'TELEGRAM_WEBHOOK_SECRET',
  'SETUP_SECRET', 'FIRST_RUN_PASSWORD', 'FIRST_RUN_PIN', 'CRON_SECRET',
  'ADMIN_IDS', 'ADMIN_ID', 'ADMIN_PASSWORD',
  'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN',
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

const store = await import(lib('store.js'));
const { AppError } = await import(lib('errors.js'));
const webhookSetup = await import(lib('webhook-setup.js'));
const { syncWebhookAfterSave } = await import(lib('system-service/webhook.js'));
const {
  verifyBotToken, getWebhookStatus, localizeWebhookStatus, localizeWebhookResult,
  sanitizeTelegramError, applyWebhook, removeWebhook,
} = webhookSetup;

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const jsonFetch = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });
const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
const configuredEnv = (env, overrides = {}) => {
  const saved = snapshotEnv();
  process.env.BOT_TOKEN = '123:test';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.NEXT_PUBLIC_APP_URL;
  delete process.env.VERCEL_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return saved;
};

const withFetch = async (impl, fn) => {
  const prev = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = prev;
  }
};

const withApi = async (api, token, fn) => {
  const prevApi = globalThis.__asbApi;
  const prevToken = globalThis.__asbApiToken;
  globalThis.__asbApi = api;
  globalThis.__asbApiToken = token;
  try {
    return await fn();
  } finally {
    if (prevApi === undefined) delete globalThis.__asbApi;
    else globalThis.__asbApi = prevApi;
    if (prevToken === undefined) delete globalThis.__asbApiToken;
    else globalThis.__asbApiToken = prevToken;
  }
};

test('webhook branches: verifyBotToken covers format, HTTP fallback, network and success', async () => {
  let res = await verifyBotToken('bad');
  check('verifyBotToken: bad format -> tokenFormatExpected', res.ok === false && res.code === 'api.webhook.tokenFormatExpected', JSON.stringify(res));

  // Ответ не JSON: res.json() отклоняется, используется HTTP-статус.
  await withFetch(async () => ({
    ok: true, status: 502, json: async () => { throw new Error('not json'); },
  }), async () => {
    res = await verifyBotToken(goodToken);
    check('verifyBotToken: non-JSON 502 -> tokenRejected with HTTP status', res.ok === false && res.code === 'api.webhook.tokenRejected' && res.params?.desc === 'HTTP 502', JSON.stringify(res));
  });

  // JSON без description и ok:false.
  await withFetch(async () => jsonFetch({ ok: false }, true, 500), async () => {
    res = await verifyBotToken(goodToken);
    check('verifyBotToken: ok:false without description -> HTTP 500', res.ok === false && res.code === 'api.webhook.tokenRejected' && res.params?.desc === 'HTTP 500', JSON.stringify(res));
  });

  // Сеть/таймаут: fetch отклоняется.
  await withFetch(async () => { throw new Error('timeout'); }, async () => {
    res = await verifyBotToken(goodToken);
    check('verifyBotToken: network timeout -> unreachable', res.ok === false && res.code === 'api.webhook.unreachable', JSON.stringify(res));
  });

  // Успешный ответ Telegram.
  await withFetch(async () => jsonFetch({
    ok: true, result: { id: 123, username: 'test_bot', first_name: 'Bot' },
  }), async () => {
    res = await verifyBotToken(` ${goodToken} `);
    check('verifyBotToken: trims token and returns bot info', res.ok === true && res.botId === 123 && res.username === 'test_bot' && res.firstName === 'Bot', JSON.stringify(res));
  });
});

test('webhook branches: getWebhookStatus covers storage, no token, API error, network and success', async () => {
  const env = configuredEnv();

  try {
    // storage: ошибка чтения конфигурации (Redis недоступен).
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
    await withFetch(async () => { throw new Error('redis down'); }, async () => {
      const status = await getWebhookStatus();
      check('getWebhookStatus: storage error -> readSettingsFailed', status.ok === false && status.reason === 'storage' && status.code === 'api.webhook.readSettingsFailed', JSON.stringify(status));
    });
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    // Нет токена.
    delete process.env.BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    await store.kvDel('app:config');
    let status = await getWebhookStatus();
    check('getWebhookStatus: no token -> tokenNotSet', status.ok === false && status.reason === 'no_token' && status.code === 'api.webhook.tokenNotSet', JSON.stringify(status));

    // Ошибка Telegram API с description.
    process.env.BOT_TOKEN = '123:test';
    await withFetch(async () => jsonFetch({ ok: false, description: 'Unauthorized' }), async () => {
      status = await getWebhookStatus();
      check('getWebhookStatus: Telegram error -> apiError with desc', status.ok === false && status.reason === 'api_error' && status.code === 'api.webhook.apiError' && status.params?.desc === 'Unauthorized', JSON.stringify(status));
    });

    // Ошибка Telegram API без description и не-JSON -> HTTP status.
    await withFetch(async () => ({
      ok: true, status: 503, json: async () => { throw new Error('html'); },
    }), async () => {
      status = await getWebhookStatus();
      check('getWebhookStatus: non-JSON -> apiError HTTP 503', status.ok === false && status.reason === 'api_error' && status.params?.desc === 'HTTP 503', JSON.stringify(status));
    });

    // Сеть/таймаут.
    await withFetch(async () => { throw new Error('timeout'); }, async () => {
      status = await getWebhookStatus();
      check('getWebhookStatus: network timeout -> statusFetchFailed', status.ok === false && status.reason === 'network' && status.code === 'api.webhook.statusFetchFailed', JSON.stringify(status));
    });

    // Успех с нормализацией отсутствующих полей и обрезкой last_error_message.
    await withFetch(async () => jsonFetch({
      ok: true,
      result: {
        url: 'https://asb.example.vercel.app/api/webhook',
        pending_update_count: '2',
        last_error_date: 123,
        last_error_message: 'x'.repeat(400),
        allowed_updates: 'not-array',
      },
    }), async () => {
      status = await getWebhookStatus();
      check(
        'getWebhookStatus: normalizes info fields',
        status.ok === true && status.connected === true && status.expectedUrl === 'https://asb.example.vercel.app/api/webhook' &&
          status.info.pending_update_count === 2 && status.info.last_error_date === 123 &&
          status.info.last_error_message.length === 300 && Array.isArray(status.info.allowed_updates) &&
          status.info.allowed_updates.length === 0 && status.hasSecret === true,
        JSON.stringify(status)
      );
    });

    // Успех без appUrl/secret: expectedUrl пуст, hasSecret false, поля по умолчанию.
    delete process.env.APP_URL;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.VERCEL_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    await withFetch(async () => jsonFetch({ ok: true, result: {} }), async () => {
      status = await getWebhookStatus();
      check(
        'getWebhookStatus: defaults for empty webhook info',
        status.ok === true && status.expectedUrl === '' && status.connected === false &&
          status.url === '' && status.info.pending_update_count === 0 &&
          status.info.last_error_date === null && status.info.last_error_message === null &&
          status.hasSecret === false,
        JSON.stringify(status)
      );
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('webhook branches: localizers pass through empty/ok results', () => {
  check('localizeWebhookStatus: null and ok pass through', localizeWebhookStatus(null) === null && localizeWebhookStatus({ ok: true, connected: false }).ok === true);
  check('localizeWebhookResult: null, ok and no-code pass through',
    localizeWebhookResult(null) === null &&
      localizeWebhookResult({ ok: true }).ok === true &&
      localizeWebhookResult({ ok: false, message: 'raw' }).message === 'raw'
  );
  check('sanitizeTelegramError: fallback and truncation',
    sanitizeTelegramError(null) === 'Telegram API error' &&
      sanitizeTelegramError('y'.repeat(500)).length === 300
  );
});

test('webhook branches: applyWebhook throws coded AppError for missing config in order', async () => {
  const env = configuredEnv();

  try {
    await store.kvDel('app:config');

    // Нет токена.
    delete process.env.BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    let err = null;
    try { await applyWebhook(); } catch (e) { err = e; }
    check('applyWebhook: no token -> AppError tokenMissing', err instanceof AppError && err.code === 'api.webhook.tokenMissing', JSON.stringify(err?.code));

    // Нет APP_URL.
    process.env.BOT_TOKEN = '123:test';
    delete process.env.APP_URL;
    err = null;
    try { await applyWebhook(); } catch (e) { err = e; }
    check('applyWebhook: no appUrl -> AppError appUrlMissing', err instanceof AppError && err.code === 'api.webhook.appUrlMissing', JSON.stringify(err?.code));

    // Не-HTTPS URL.
    process.env.APP_URL = 'http://insecure.example';
    err = null;
    try { await applyWebhook(); } catch (e) { err = e; }
    check('applyWebhook: non-HTTPS appUrl -> AppError appUrlHttps', err instanceof AppError && err.code === 'api.webhook.appUrlHttps', JSON.stringify(err?.code));

    // Нет секрета вебхука.
    process.env.APP_URL = 'https://asb.example.vercel.app';
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    err = null;
    try { await applyWebhook(); } catch (e) { err = e; }
    check('applyWebhook: no secret -> AppError secretMissing', err instanceof AppError && err.code === 'api.webhook.secretMissing', JSON.stringify(err?.code));
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('webhook branches: applyWebhook handles setWebhook, setMyCommands and getWebhookInfo failures', async () => {
  const env = configuredEnv();

  try {
    await store.kvDel('app:config');

    // setWebhook падает: ошибка санитизируется, токен и URL API не утекают.
    await withApi({
      setWebhook: async () => { throw new Error('bad https://api.telegram.org/bot123:test/setWebhook'); },
    }, '123:test', async () => {
      let err = null;
      try { await applyWebhook(); } catch (e) { err = e; }
      check(
        'applyWebhook: setWebhook error sanitized',
        err instanceof Error && !(err instanceof AppError) &&
          !String(err.message).includes('123:test') && !/api\.telegram\.org/.test(err.message) &&
          /Telegram API/.test(err.message),
        err?.message
      );
    });

    // setMyCommands падает: webhook установлен, commandsOk=false, ошибка санитизирована,
    // getWebhookInfo всё равно вызывается.
    let infoCalls = 0;
    await withApi({
      setWebhook: async () => true,
      setMyCommands: async () => { throw new Error('cmds https://api.telegram.org/bot123:test/setMyCommands'); },
      getWebhookInfo: async () => { infoCalls++; return { url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0 }; },
    }, '123:test', async () => {
      const res = await applyWebhook();
      check(
        'applyWebhook: setMyCommands failure keeps webhook and sanitizes error',
        res.commandsOk === false && res.webhook?.url === 'https://asb.example.vercel.app/api/webhook' &&
          infoCalls === 1 && res.webhookInfoError === undefined &&
          !String(res.commandsError).includes('123:test') && !/api\.telegram\.org/.test(res.commandsError),
        JSON.stringify(res)
      );
    });

    // getWebhookInfo падает: info=null, webhookInfoError санитизирован.
    const setWebhookCalls = [];
    await withApi({
      setWebhook: async (url, opts) => { setWebhookCalls.push([url, opts]); return true; },
      setMyCommands: async () => true,
      getWebhookInfo: async () => { throw new Error('info https://api.telegram.org/bot123:test/getWebhookInfo'); },
    }, '123:test', async () => {
      const res = await applyWebhook();
      check(
        'applyWebhook: getWebhookInfo failure -> null webhook and sanitized webhookInfoError',
        res.webhook === null && res.commandsOk === true &&
          setWebhookCalls.length === 1 && setWebhookCalls[0][1].drop_pending_updates === false &&
          !String(res.webhookInfoError).includes('123:test') && !/api\.telegram\.org/.test(res.webhookInfoError),
        JSON.stringify(res)
      );
    });

    // Успех: info нормализуется, drop_pending_updates=true.
    const calls = [];
    await withApi({
      setWebhook: async (url, opts) => { calls.push(['setWebhook', url, opts]); return true; },
      setMyCommands: async (cmds, opts) => { calls.push(['setMyCommands', cmds, opts]); return true; },
      getWebhookInfo: async () => ({
        url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: '5',
        last_error_date: 11, last_error_message: 'last', allowed_updates: ['message'],
      }),
    }, '123:test', async () => {
      const res = await applyWebhook({ dropPendingUpdates: true });
      check(
        'applyWebhook: success normalizes webhook info and sets three command locales',
        res.webhookUrl === 'https://asb.example.vercel.app/api/webhook' &&
          res.webhook.pending_update_count === 5 && res.webhook.last_error_date === 11 &&
          res.webhook.last_error_message === 'last' && res.webhook.allowed_updates.length === 1 &&
          res.commandsOk === true && res.commands > 0 &&
          calls.some((c) => c[0] === 'setWebhook' && c[2].drop_pending_updates === true) &&
          calls.filter((c) => c[0] === 'setMyCommands').length === 3,
        JSON.stringify(res)
      );
    });

    // removeWebhook по умолчанию передаёт drop_pending_updates:false.
    const deleteCalls = [];
    await withApi({
      deleteWebhook: async (opts) => { deleteCalls.push(opts); return true; },
    }, '123:test', async () => {
      const res = await removeWebhook();
      check('removeWebhook: default drop flag false', res.ok === true && deleteCalls.length === 1 && deleteCalls[0].drop_pending_updates === false, JSON.stringify(deleteCalls));
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('webhook branches: syncWebhookAfterSave covers skip, success, coded and uncoded errors', async () => {
  const env = configuredEnv();

  try {
    await store.kvDel('app:config');

    // Нет токена: apply не вызывается, статус берётся из getWebhookStatus.
    {
      const saved = snapshotEnv();
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      try {
        const synced = await syncWebhookAfterSave({ botToken: '', appUrl: '', webhookSecret: '' });
        check(
          'syncWebhookAfterSave: no token -> webhookResult null and status no_token',
          synced.webhookResult === null && synced.webhook?.ok === false &&
            synced.webhook?.reason === 'no_token' && synced.webhook?.code === 'api.webhook.tokenNotSet',
          JSON.stringify(synced)
        );
      } finally {
        restoreEnv(saved);
      }
    }

    // skipWebhook=true: apply не вызывается, вебхук-статус возвращается.
    await withFetch(async () => jsonFetch({
      ok: true, result: { url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0, allowed_updates: ['message'] },
    }), async () => {
      const synced = await syncWebhookAfterSave({
        botToken: '123:test', appUrl: 'https://asb.example.vercel.app', webhookSecret: 'secret_12345678',
      }, { skipWebhook: true });
      check(
        'syncWebhookAfterSave: skipWebhook -> no apply, status ok',
        synced.webhookResult === null && synced.webhook?.ok === true && synced.webhook?.connected === true,
        JSON.stringify(synced)
      );
    });

    // Успешное применение: webhookResult ok, webhook ok/connected/expectedUrl.
    await withApi({
      setWebhook: async () => true,
      setMyCommands: async () => true,
      getWebhookInfo: async () => ({
        url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 1,
        last_error_date: null, last_error_message: null, allowed_updates: ['message'],
      }),
    }, '123:test', async () => {
      const synced = await syncWebhookAfterSave({
        botToken: '123:test', appUrl: 'https://asb.example.vercel.app', webhookSecret: 'secret_12345678',
      });
      check(
        'syncWebhookAfterSave: success -> webhookResult ok and connected status',
        synced.webhookResult?.ok === true && synced.webhookResult?.webhookUrl === 'https://asb.example.vercel.app/api/webhook' &&
          synced.webhook?.ok === true && synced.webhook?.connected === true &&
          synced.webhook?.expectedUrl === 'https://asb.example.vercel.app/api/webhook' &&
          synced.webhook?.hasSecret === true && synced.webhook?.info?.pending_update_count === 1,
        JSON.stringify(synced)
      );
    });

    // AppError с code: не-HTTP URL -> skipped=true, code/params без message.
    {
      const saved = snapshotEnv();
      process.env.APP_URL = 'http://insecure.example';
      try {
        const synced = await syncWebhookAfterSave({
          botToken: '123:test', appUrl: 'http://insecure.example', webhookSecret: 'secret_12345678',
        });
        check(
          'syncWebhookAfterSave: AppError code -> skipped=true, code preserved',
          synced.webhookResult?.ok === false && synced.webhookResult?.skipped === true &&
            synced.webhookResult?.code === 'api.webhook.appUrlHttps' &&
            !('message' in synced.webhookResult) && !('error' in synced.webhookResult) &&
            synced.webhook?.ok === false && synced.webhook?.skipped === true &&
            synced.webhook?.code === 'api.webhook.appUrlHttps',
          JSON.stringify(synced)
        );
      } finally {
        restoreEnv(saved);
      }
    }

    // AppError с code: HTTPS URL, но нет секрета -> skipped=false.
    {
      const saved = snapshotEnv();
      delete process.env.TELEGRAM_WEBHOOK_SECRET;
      try {
        const synced = await syncWebhookAfterSave({
          botToken: '123:test', appUrl: 'https://asb.example.vercel.app', webhookSecret: '',
        });
        check(
          'syncWebhookAfterSave: AppError on HTTPS -> skipped=false, code preserved',
          synced.webhookResult?.ok === false && synced.webhookResult?.skipped === false &&
            synced.webhookResult?.code === 'api.webhook.secretMissing' &&
            synced.webhook?.ok === false && synced.webhook?.skipped === false &&
            synced.webhook?.code === 'api.webhook.secretMissing',
          JSON.stringify(synced)
        );
      } finally {
        restoreEnv(saved);
      }
    }

    // Не-AppError: сообщение санитизировано, code отсутствует (ветка webhook.message).
    await withApi({
      setWebhook: async () => { throw new Error('boom https://api.telegram.org/bot123:test/setWebhook'); },
    }, '123:test', async () => {
      const synced = await syncWebhookAfterSave({
        botToken: '123:test', appUrl: 'https://asb.example.vercel.app', webhookSecret: 'secret_12345678',
      });
      check(
        'syncWebhookAfterSave: uncoded error -> sanitized message in result and status',
        synced.webhookResult?.ok === false && synced.webhookResult?.skipped === false &&
          !('code' in synced.webhookResult) &&
          !String(synced.webhookResult.message).includes('123:test') &&
          !/api\.telegram\.org/.test(synced.webhookResult.message) &&
          synced.webhook?.ok === false && synced.webhook?.skipped === false &&
          !('code' in synced.webhook) && synced.webhook?.message === synced.webhookResult.message,
        JSON.stringify(synced)
      );
    });
  } finally {
    await store.kvDel('app:config');
    restoreEnv(env);
  }
});

test('webhook branches: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL WEBHOOK BRANCH TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
