import test from 'node:test';
import { createChecker } from './ui-interactive-helpers.mjs';

const { check, assertDone } = createChecker();
const store = await import('../lib/store.js');
const metrics = await import('../lib/metrics.js');
const obs = await import('../lib/observability.js');
const heartbeat = await import('../lib/ads/cron-heartbeat.js');
const healthRoute = await import('../app/api/health/route.js');
const { requireSharedSecret } = await import('../lib/api-auth.js');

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

test('observability: sink payload, auth header, failure handling and no-op without URL', async () => {
  const origFetch = globalThis.fetch;
  const prevWarn = console.warn;
  const warns = [];
  console.warn = (...args) => warns.push(args.join(' '));
  try {
    await withEnv({ OBSERVABILITY_WEBHOOK_URL: undefined, OBSERVABILITY_TOKEN: undefined }, async () => {
      check('sink: disabled without URL', obs.observabilitySinkConfigured() === false && (await obs.sendObservability({ type: 'event' })) === false);
    });
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return { ok: true, status: 200 };
    };
    metrics.resetMetrics();
    metrics.incMetric('webhook.errors', 2);
    await withEnv({
      OBSERVABILITY_WEBHOOK_URL: 'https://sink.example/hook',
      OBSERVABILITY_TOKEN: 'sink-token',
      VERCEL_ENV: 'production',
    }, async () => {
      check('sink: configured with URL', obs.observabilitySinkConfigured() === true);
      const ok = await obs.flushObservabilityMetrics({ cronAuth: 'header', botDeleted: 1 });
      const body = JSON.parse(calls[0].init.body);
      check('sink: flush posts metrics envelope', ok === true && calls.length === 1 && calls[0].url === 'https://sink.example/hook' && calls[0].init.method === 'POST');
      check('sink: bearer token, source and payload fields', calls[0].init.headers.Authorization === 'Bearer sink-token' && body.source === 'telegram-antispam-bot' && body.env === 'production' && body.type === 'metrics' && body.metrics.counters['webhook.errors'] === 2 && body.cronAuth === 'header' && body.botDeleted === 1 && typeof body.ts === 'string');
    });
    globalThis.fetch = async () => { throw new Error('sink offline'); };
    await withEnv({ OBSERVABILITY_WEBHOOK_URL: 'https://sink.example/hook', OBSERVABILITY_TOKEN: undefined }, async () => {
      const ok = await obs.sendObservability({ type: 'event' });
      check('sink: network failure returns false and warns', ok === false && warns.some((w) => /sink failed/.test(w)));
    });
  } finally {
    globalThis.fetch = origFetch;
    console.warn = prevWarn;
    metrics.resetMetrics();
  }
  assertDone();
});

test('observability: webhook error spike alert and cooldown', async () => {
  const origFetch = globalThis.fetch;
  const prevError = console.error;
  const errors = [];
  console.error = (...args) => errors.push(args.join(' '));
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, status: 200 };
  };
  obs.resetObservabilityStateForTests();
  try {
    await withEnv({
      OBSERVABILITY_WEBHOOK_URL: 'https://sink.example/hook',
      OBSERVABILITY_TOKEN: undefined,
      ALERT_WEBHOOK_ERRORS: '3',
      ALERT_WEBHOOK_WINDOW_MS: '60000',
    }, async () => {
      check('alert: below threshold no alert', (await obs.reportWebhookError(new Error('e1'), 1000)) === false);
      check('alert: second error no alert', (await obs.reportWebhookError(new Error('e2'), 2000)) === false);
      check('alert: third error triggers alert', (await obs.reportWebhookError(new Error('boom'), 3000)) === true);
      check('alert: payload and structured log', calls.length === 1 && calls[0].body.type === 'alert' && calls[0].body.alert === 'webhook_errors_spike' && calls[0].body.errors === 3 && calls[0].body.error === 'boom' && errors.some((l) => l.includes('webhook errors spike')));
      check('alert: cooldown suppresses repeats', (await obs.reportWebhookError(new Error('e4'), 4000)) === false && calls.length === 1);
      check('alert: old timestamps expire outside window', (await obs.reportWebhookError(new Error('e5'), 65000)) === false);
      await obs.reportWebhookError(new Error('e6'), 66000);
      const afterCooldown = await obs.reportWebhookError(new Error('e7'), 67000);
      check('alert: alert repeats after window and cooldown', afterCooldown === true && calls.length === 2);
    });
  } finally {
    globalThis.fetch = origFetch;
    console.error = prevError;
    obs.resetObservabilityStateForTests();
  }
  assertDone();
});

test('observability: cron health alert cooldown', async () => {
  const origFetch = globalThis.fetch;
  const prevError = console.error;
  const calls = [];
  console.error = () => {};
  globalThis.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, status: 200 };
  };
  obs.resetObservabilityStateForTests();
  try {
    await withEnv({ OBSERVABILITY_WEBHOOK_URL: 'https://sink.example/hook', OBSERVABILITY_TOKEN: undefined, ALERT_CRON_COOLDOWN_MS: '60000' }, async () => {
      check('cron alert: healthy cron no alert', (await obs.reportCronHealthAlert({ stale: false, lastOk: true, ageMs: 1000, runs: 5 }, 1000)) === false);
      check('cron alert: stale cron triggers alert', (await obs.reportCronHealthAlert({ stale: true, lastOk: true, ageMs: 200000, runs: 5 }, 2000)) === true);
      check('cron alert: cooldown suppresses repeat', (await obs.reportCronHealthAlert({ stale: true, lastOk: true, ageMs: 210000, runs: 5 }, 3000)) === false && calls.length === 1 && calls[0].alert === 'cron_heartbeat_stale');
      check('cron alert: after cooldown repeats', (await obs.reportCronHealthAlert({ stale: false, lastOk: false, ageMs: 1000, runs: 5 }, 70000)) === true && calls.length === 2);
    });
  } finally {
    globalThis.fetch = origFetch;
    console.error = prevError;
    obs.resetObservabilityStateForTests();
  }
  assertDone();
});

test('/api/health: ok, stale and failed cron heartbeat states', async () => {
  const prevEnv = process.env.HEALTH_CRON_STALE_MS;
  process.env.HEALTH_CRON_STALE_MS = '150000';
  try {
    await store.kvDel('cron:ads:last');
    let res = await healthRoute.GET();
    let body = await res.json();
    check('health: no heartbeat -> 503 stale', res.status === 503 && body.ok === false && body.cron.stale === true && body.cron.lastOk === null && res.headers.get('cache-control') === 'no-store');

    await heartbeat.recordCronHeartbeat({ sent: 0, legacyAuth: true });
    res = await healthRoute.GET();
    body = await res.json();
    check('health: fresh heartbeat -> 200 ok', res.status === 200 && body.ok === true && body.cron.stale === false && body.cron.lastOk === true && body.cron.legacyAuth === true && body.cron.runs >= 1);

    const prev = await heartbeat.getCronHeartbeat();
    await store.setJSON('cron:ads:last', { ...prev, at: Date.now() - 200000, ok: true });
    res = await healthRoute.GET();
    body = await res.json();
    check('health: old heartbeat -> 503 stale', res.status === 503 && body.ok === false && body.cron.stale === true && body.cron.ageMs >= 200000);

    await store.setJSON('cron:ads:last', { ...prev, at: Date.now(), ok: false, error: 'boom' });
    res = await healthRoute.GET();
    body = await res.json();
    check('health: failed heartbeat -> 503 lastOk false', res.status === 503 && body.ok === false && body.cron.stale === false && body.cron.lastOk === false && !('error' in body.cron));
  } finally {
    await store.kvDel('cron:ads:last');
    if (prevEnv === undefined) delete process.env.HEALTH_CRON_STALE_MS;
    else process.env.HEALTH_CRON_STALE_MS = prevEnv;
  }
  assertDone();
});

test('cron auth telemetry: heartbeat records legacy/header mode and metrics counters', async () => {
  const prevSetup = process.env.SETUP_SECRET;
  process.env.SETUP_SECRET = 'setup_12345678';
  await store.kvDel('app:config', 'cron:ads:last');
  metrics.resetMetrics();
  try {
    const headerReq = new Request('https://example.test/api/cron/ads', { method: 'POST', headers: { authorization: 'Bearer setup_12345678' } });
    const headerAuth = await requireSharedSecret(headerReq);
    check('cron auth: header result legacy=false', headerAuth.error === undefined && headerAuth.legacy === false);
    const legacyReq = new Request('https://example.test/api/cron/ads?secret=setup_12345678');
    const legacyAuth = await requireSharedSecret(legacyReq, { allowLegacyQuery: true });
    check('cron auth: legacy query result legacy=true', legacyAuth.error === undefined && legacyAuth.legacy === true);
    const snap = metrics.metricsSnapshot();
    check('cron auth: metrics count both modes', snap.counters['cron.auth.header'] === 1 && snap.counters['cron.auth.legacy'] === 1);

    const hbLegacy = await heartbeat.recordCronHeartbeat({ legacyAuth: true, ok: true });
    const storedLegacy = await heartbeat.getCronHeartbeat();
    const hbHeader = await heartbeat.recordCronHeartbeat({ legacyAuth: false, ok: true });
    const storedHeader = await heartbeat.getCronHeartbeat();
    check('heartbeat: legacyAuth recorded and overwritten', hbLegacy?.legacyAuth === true && storedLegacy?.legacyAuth === true && hbHeader?.legacyAuth === false && storedHeader?.legacyAuth === false);
  } finally {
    if (prevSetup === undefined) delete process.env.SETUP_SECRET;
    else process.env.SETUP_SECRET = prevSetup;
    await store.kvDel('cron:ads:last', 'app:config');
    metrics.resetMetrics();
  }
  assertDone();
});
