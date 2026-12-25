import test from 'node:test';
import { createChecker } from './ui-interactive-helpers.mjs';

const { check, assertDone } = createChecker();

const store = await import('../lib/store.js');
const config = await import('../lib/config.js');
const runtimeConfig = await import('../lib/runtime-config.js');
const settingsStore = await import('../lib/settings-store.js');
const { logger, redact } = await import('../lib/logger.js');
const metrics = await import('../lib/metrics.js');
const { sanitizeSettings } = await import('../lib/settings.js');
const { requireSharedSecret } = await import('../lib/api-auth.js');
const nextConfig = (await import('../next.config.mjs')).default;

const withEnv = async (vars, fn) => {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return await fn();
  } finally {
    for (const k of Object.keys(vars)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
};

test('security headers and CSP include Telegram WebApp script', async () => {
  check('next config: poweredByHeader disabled', nextConfig.poweredByHeader === false);
  const entries = await nextConfig.headers();
  check('next config: global headers rule', Array.isArray(entries) && entries.length === 1 && entries[0].source === '/:path*');
  const headers = new Map(entries[0].headers.map((h) => [h.key, h.value]));
  const csp = headers.get('Content-Security-Policy') || '';
  check('headers: CSP allows telegram.org script and blocks objects', csp.includes("script-src 'self' 'unsafe-inline' https://telegram.org") && csp.includes("object-src 'none'") && csp.includes('frame-ancestors'));
  check('headers: HSTS, nosniff, referrer and permissions policy', /max-age=63072000/.test(headers.get('Strict-Transport-Security') || '') && headers.get('X-Content-Type-Options') === 'nosniff' && headers.get('Referrer-Policy') === 'strict-origin-when-cross-origin' && /camera=\(\)/.test(headers.get('Permissions-Policy') || ''));
  assertDone();
});

test('logger: structured JSON, redaction, truncation and levels', async () => {
  const prevWarn = console.warn;
  const prevError = console.error;
  const warns = [];
  const errors = [];
  const captureLog = (fn) => {
    const prev = console.log;
    const out = [];
    console.log = (...args) => out.push(args.join(' '));
    try {
      fn();
    } finally {
      console.log = prev;
    }
    return out;
  };
  console.warn = (...args) => warns.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  try {
    await withEnv({ LOG_LEVEL: 'warn' }, async () => {
      const infos = captureLog(() => logger.info('hidden info'));
      logger.warn('visible warning', {
        token: 'SECRET_TOKEN',
        nested: { password: 'p@ss', ok: 42, apiKey: 'k' },
        long: 'x'.repeat(650),
      });
      const entry = JSON.parse(warns[0]);
      check('logger: info suppressed, warn emitted as JSON', infos.length === 0 && warns.length === 1 && entry.level === 'warn' && entry.msg === 'visible warning');
      check('logger: secret fields redacted and long values truncated', entry.fields.token === '[redacted]' && entry.fields.nested.password === '[redacted]' && entry.fields.nested.apiKey === '[redacted]' && entry.fields.nested.ok === 42 && entry.fields.long.length === 501);
    });
    const debugOut = captureLog(() => logger.debug('hidden debug'));
    check('logger: default level suppresses debug', debugOut.length === 0);
    logger.error(new Error('boom'), { authorization: 'Bearer abc', cookie: 'c=1' });
    const errEntry = JSON.parse(errors.at(-1));
    check('logger: Error message and nested secrets redacted', errEntry.level === 'error' && errEntry.msg === 'Error: boom' && errEntry.fields.authorization === '[redacted]' && errEntry.fields.cookie === '[redacted]');
    const plainOut = captureLog(() => logger.info('plain', 'second', 3));
    const infoEntry = JSON.parse(plainOut.at(-1));
    check('logger: variadic details serialized', infoEntry.level === 'info' && Array.isArray(infoEntry.fields.details) && infoEntry.fields.details.length === 2);
    const circular = { a: 1 };
    circular.self = circular;
    const red = redact(circular);
    check('logger: circular object redacted safely', red.self === '[circular]' && red.a === 1 && redact(null) === null && redact(10n) === '10');
  } finally {
    console.warn = prevWarn;
    console.error = prevError;
  }
  assertDone();
});

test('metrics: counters, timings and snapshot', async () => {
  metrics.resetMetrics();
  metrics.incMetric('a.counter', 2);
  metrics.incMetric('a.counter');
  metrics.observeMetric('a.latency', 10);
  metrics.observeMetric('a.latency', 30);
  metrics.observeMetric('a.latency', -5);
  const stop = metrics.startTimer('a.timer');
  stop();
  const snap = metrics.metricsSnapshot();
  check('metrics: counters accumulate', snap.counters['a.counter'] === 3);
  check('metrics: timings aggregated', snap.timings['a.latency'].count === 3 && snap.timings['a.latency'].sum === 40 && snap.timings['a.latency'].min === 0 && snap.timings['a.latency'].max === 30 && snap.timings['a.timer'].count === 1);
  metrics.resetMetrics();
  const empty = metrics.metricsSnapshot();
  check('metrics: reset clears state', Object.keys(empty.counters).length === 0 && Object.keys(empty.timings).length === 0);
  assertDone();
});

test('config cache: TTL hit, fresh bypass, invalidation on update', async () => {
  const chatId = -970001;
  await withEnv({ ASB_CONFIG_CACHE_MS: '6000' }, async () => {
    runtimeConfig.invalidateConfigCache();
    await store.kvDel('app:config');
    const baseDoc = {
      version: 1,
      updatedAt: Date.now(),
      updatedBy: 'test',
      adminIds: [123456],
      adminIdsConfigured: true,
      appUrl: 'https://one.example',
      botUsername: '',
      botId: 0,
      authVersion: 1,
      secrets: config.encryptSecrets({ webhookSecret: 'secret_12345678' }),
    };
    await store.setJSON('app:config', baseDoc);
    const first = await runtimeConfig.getConfig();
    await store.setJSON('app:config', { ...baseDoc, appUrl: 'https://two.example' });
    const cached = await runtimeConfig.getConfig();
    const fresh = await runtimeConfig.getConfig({ fresh: true });
    check('config cache: second read uses cached value', first.appUrl === 'https://one.example' && cached.appUrl === 'https://one.example');
    check('config cache: fresh=true bypasses cache', fresh.appUrl === 'https://two.example');
    const updated = await runtimeConfig.updateSystemConfig({ appUrl: 'https://three.example' });
    const afterUpdate = await runtimeConfig.getConfig();
    check('config cache: update invalidates cache', updated.ok === true && afterUpdate.appUrl === 'https://three.example');
    runtimeConfig.invalidateConfigCache();
    await store.kvDel('app:config');
    void chatId;
  });
  assertDone();
});

test('settings cache: TTL hit, fresh bypass, invalidation on save', async () => {
  const chatId = -970002;
  await withEnv({ ASB_SETTINGS_CACHE_MS: '6000' }, async () => {
    settingsStore.clearSettingsCache();
    await store.kvDel(`chat:settings:${chatId}`);
    await settingsStore.saveSettings(chatId, { enabled: false });
    await store.setJSON(`chat:settings:${chatId}`, sanitizeSettings({ enabled: true }));
    const cached = await settingsStore.getSettings(chatId);
    const fresh = await settingsStore.getSettings(chatId, { fresh: true });
    check('settings cache: cached value returned', cached.enabled === false && fresh.enabled === true);
    await settingsStore.saveSettings(chatId, { enabled: false });
    const afterSave = await settingsStore.getSettings(chatId);
    check('settings cache: save merges fresh data and refreshes cache', afterSave.enabled === false);
    settingsStore.invalidateSettingsCache(chatId);
    const invalidated = await settingsStore.getSettings(chatId);
    check('settings cache: invalidate forces reread', invalidated.enabled === false);
    settingsStore.clearSettingsCache();
    await store.kvDel(`chat:settings:${chatId}`);
  });
  assertDone();
});

test('getJSONMany: memory fallback and Redis pipeline batching', async () => {
  await store.setJSON('many:a', { x: 1 });
  await store.setJSON('many:b', [1, 2]);
  const rows = await store.getJSONMany(['many:a', 'many:b', 'many:missing']);
  check('getJSONMany: memory reads all values', rows.length === 3 && rows[0]?.x === 1 && Array.isArray(rows[1]) && rows[2] === null);
  check('getJSONMany: empty keys returns empty', (await store.getJSONMany([])).length === 0);
  await store.kvDel('many:a', 'many:b');

  const origFetch = globalThis.fetch;
  try {
    await withEnv({ UPSTASH_REDIS_REST_URL: 'https://redis.mock', UPSTASH_REDIS_REST_TOKEN: 'mock-token' }, async () => {
      const calls = [];
      metrics.resetMetrics();
      globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), body: JSON.parse(init.body) });
        return {
          ok: true,
          status: 200,
          json: async () => [
            { result: JSON.stringify({ x: 1 }) },
            { result: null },
            { result: 'not-json' },
          ],
        };
      };
      const res = await store.getJSONMany(['a', 'b', 'c']);
      const snap = metrics.metricsSnapshot();
      check('getJSONMany: one Redis pipeline request', calls.length === 1 && /\/pipeline$/.test(calls[0].url) && JSON.stringify(calls[0].body) === JSON.stringify([['GET', 'a'], ['GET', 'b'], ['GET', 'c']]));
      check('getJSONMany: parses JSON and tolerates missing/invalid', res.length === 3 && res[0]?.x === 1 && res[1] === null && res[2] === null);
      check('redis pipeline: metrics recorded', snap.counters['redis.commands'] === 3 && snap.timings['redis.pipeline_ms']?.count === 1);
    });
  } finally {
    globalThis.fetch = origFetch;
    metrics.resetMetrics();
  }
  assertDone();
});

test('shared secret: header-only by default, legacy cron query fallback gated by env', async () => {
  const prevSetup = process.env.SETUP_SECRET;
  const prevLegacy = process.env.CRON_LEGACY_QUERY;
  process.env.SETUP_SECRET = 'setup_12345678';
  await store.kvDel('app:config');
  try {
    const headerReq = new Request('https://example.test/api/cron/ads', {
      method: 'POST',
      headers: { authorization: 'Bearer setup_12345678' },
    });
    const okHeader = await requireSharedSecret(headerReq);
    check('shared secret: header accepted', okHeader.error === undefined);

    const queryReq = () => new Request('https://example.test/api/cron/ads?secret=setup_12345678');
    const strict = await requireSharedSecret(queryReq());
    check('shared secret: query rejected unless legacy allowed', strict.error?.status === 403);
    const legacy = await requireSharedSecret(queryReq(), { allowLegacyQuery: true });
    check('shared secret: legacy query accepted for old cron jobs', legacy.error === undefined);
    process.env.CRON_LEGACY_QUERY = '0';
    const disabled = await requireSharedSecret(queryReq(), { allowLegacyQuery: true });
    check('shared secret: legacy query can be disabled by env', disabled.error?.status === 403);
  } finally {
    if (prevSetup === undefined) delete process.env.SETUP_SECRET;
    else process.env.SETUP_SECRET = prevSetup;
    if (prevLegacy === undefined) delete process.env.CRON_LEGACY_QUERY;
    else process.env.CRON_LEGACY_QUERY = prevLegacy;
    await store.kvDel('app:config');
  }
  assertDone();
});
