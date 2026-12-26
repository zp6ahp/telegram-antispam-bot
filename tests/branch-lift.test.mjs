import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

const ENV_KEYS = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN',
  'ADMIN_IDS', 'ADMIN_PASSWORD', 'SESSION_REVOKE_FAIL_CLOSED', 'SESSION_REVOKE_CACHE_TTL_MS',
  'CAPTCHA_CLEANUP_DISTRIBUTED', 'SESSION_SECRET', 'BOT_TOKEN', 'APP_URL'];
const snapshotEnv = () => Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const restoreEnv = (snap) => {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
};
for (const k of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'ADMIN_IDS', 'ADMIN_PASSWORD', 'CAPTCHA_CLEANUP_DISTRIBUTED']) delete process.env[k];
process.env.SESSION_SECRET = 'branch-lift-secret';
process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example';

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const format = await import(lib('format.js'));
const validation = await import(lib('config/validation.js'));
const { buildMigrationFailureMarker, saveMigrationFailureMarker } = await import(lib('chatdata/migration-marker.js'));
const metrics = await import(lib('captcha/metrics.js'));
const lock = await import(lib('ads/lock.js'));
const sendState = await import(lib('ads/send-state.js'));
const secrets = await import(lib('auth/secrets.js'));
const sessionToken = await import(lib('auth/session-token.js'));
const revoke = await import(lib('auth/session-revoke.js'));
const trust = await import(lib('sandbox.js'));
const cleanup = await import(lib('captcha/cleanup.js'));
const { mapLimit } = await import(lib('async.js'));
const { t } = await import(lib('i18n/index.js'));
const { isLockTimeout, LOCK_TIMEOUT_CODE } = await import(lib('store.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const withRedis = async (handler, fn) => {
  const saved = snapshotEnv();
  const prevFetch = globalThis.fetch;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.mock';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-token';
  globalThis.fetch = async (url, init) => {
    const out = await handler(String(url), init);
    return out;
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = prevFetch;
    restoreEnv(saved);
  }
};
const redisOk = (values) => ({ ok: true, status: 200, json: async () => values });

test('format.js branches: names, mention, duration, date and list text', () => {
  const { fullName, mention, truncate, parseDuration, formatDuration, formatDateTime, listText, escapeHtml } = format;
  check('format: fullName variants', fullName(null, 'en') === 'User' && fullName({ username: 'u' }) === 'u' &&
    fullName({ first_name: 'A', last_name: 'B' }) === 'A B' && fullName({ id: 7 }) === 'ID 7');
  check('format: mention null and non-positive id', mention(null, 'en') === 'User' &&
    mention({ id: 0, first_name: '<x>' }) === '<b>&lt;x&gt;</b>' &&
    mention({ id: 5, first_name: 'A' }) === '<a href="tg://user?id=5">A</a>');
  check('format: truncate', truncate('abcdef', 3) === 'ab…' && truncate(null) === '' && truncate('abc', 10) === 'abc');
  check('format: parseDuration units', parseDuration(null) === null && parseDuration('abc') === null &&
    parseDuration('0m') === null && parseDuration('10') === 600000 && parseDuration('5s') === 60000 &&
    parseDuration('2h') === 7200000 && parseDuration('1d') === 86400000 && parseDuration('1w') === 604800000);
  check('format: formatDuration', formatDuration(0, 'en') === '0 sec' &&
    formatDuration(90061000, 'en') === '1 d 1 h 1 min' &&
    formatDuration(61000, 'en') === '1 min 1 sec' && formatDuration(5000, 'en') === '5 sec');
  const d = new Date(Date.UTC(2025, 0, 2, 3, 4, 5));
  check('format: formatDateTime invalid fallback', formatDateTime('bad', { fallback: '--' }) === '--');
  check('format: formatDateTime full options unknown locale', /2025/.test(formatDateTime(d, { year: true, seconds: true, locale: 'xx' })));
  check('format: escapeHtml and listText', escapeHtml(null) === '' && listText(['a', 'b']) === 'a\nb' &&
    listText(null) === '' && listText('x') === 'x');
});

test('config validation branches', () => {
  const { parseAdminIdList, parseAdminIdsInput, isValidPassword, isTelegramTokenFormat, normalizeAppUrl, normalizeWebhookSecret, isAdminId } = validation;
  check('parseAdminIdList: array, string, other, duplicates, invalid, limit', JSON.stringify(parseAdminIdList(['1', null, 'x', '1', '2'])) === '[1,2]' &&
    JSON.stringify(parseAdminIdList('3, 4;x')) === '[3,4]' && JSON.stringify(parseAdminIdList(42)) === '[]' &&
    parseAdminIdList(Array.from({ length: 105 }, (_, i) => String(i + 1))).length === 100);
  check('parseAdminIdsInput: array/string/empty', JSON.stringify(parseAdminIdsInput([' 1 ', null, '2'])) === JSON.stringify({ ok: true, ids: [1, 2] }) &&
    JSON.stringify(parseAdminIdsInput('1 2')) === JSON.stringify({ ok: true, ids: [1, 2] }) &&
    JSON.stringify(parseAdminIdsInput(null)) === JSON.stringify({ ok: true, ids: [] }));
  check('parseAdminIdsInput: invalid branches', parseAdminIdsInput(42).code === 'api.admin.invalidIds' &&
    parseAdminIdsInput(Array.from({ length: 101 }, () => '1')).code === 'api.admin.tooManyIds' &&
    parseAdminIdsInput('abc').code === 'api.admin.invalidId' &&
    parseAdminIdsInput('0').code === 'api.admin.invalidIdShort');
  check('password/token format', isValidPassword('12345678') && !isValidPassword('short') && !isValidPassword(123) &&
    isTelegramTokenFormat('12345:' + 'a'.repeat(25)) && !isTelegramTokenFormat('bad'));
  check('normalizeAppUrl branches', normalizeAppUrl('') === '' && normalizeAppUrl('ftp://x') === null &&
    normalizeAppUrl('https://user:pass@x.com') === null && normalizeAppUrl('https://x.com/a/') === 'https://x.com/a' &&
    normalizeAppUrl('not a url') === null && normalizeAppUrl('http://[bad') === null);
  check('normalizeWebhookSecret branches', normalizeWebhookSecret('') === '' && normalizeWebhookSecret('short') === null &&
    normalizeWebhookSecret('secret_12345678') === 'secret_12345678');
  check('isAdminId branches', isAdminId([123], '123') && !isAdminId([123], 'x') && !isAdminId(null, 1));
});

test('chatdata info branches: fresh, existing merge, inactive and missing', async () => {
  const chatId = -9100;
  const fresh = await chatdata.saveChatInfo({ id: chatId, title: 'Fresh', username: 'fresh_u', type: 'group' }, { active: false });
  check('saveChatInfo: fresh inactive', fresh.title === 'Fresh' && fresh.username === 'fresh_u' && fresh.active === false);
  const merged = await chatdata.saveChatInfo({ id: chatId }, {});
  check('saveChatInfo: existing keeps title/username/type/addedAt', merged.title === 'Fresh' && merged.username === 'fresh_u' &&
    merged.type === 'group' && merged.addedAt === fresh.addedAt && merged.active === false);
  const defaultInfo = await chatdata.saveChatInfo({ id: -9101 });
  check('saveChatInfo: defaults', defaultInfo.title === 'Untitled' && defaultInfo.username === '' && defaultInfo.type === 'supergroup' && defaultInfo.active === true);
  const inactive = await chatdata.markChatInactive(chatId);
  check('markChatInactive: existing', inactive.active === false && inactive.updatedAt >= fresh.updatedAt);
  check('markChatInactive: missing returns null', (await chatdata.markChatInactive(-9199)) === null);
  await chatdata.removeChat(chatId).catch(() => {});
  await chatdata.removeChat(-9101).catch(() => {});
});

test('migration-marker branches', async () => {
  const m1 = buildMigrationFailureMarker({ oldId: '1', newId: '2', startedAt: 10, error: 'plain error', rollbackReport: null });
  check('marker: null report', m1.rollbackIncomplete === true && m1.rollback.ok === false && m1.rollback.errors.length === 0 && m1.error === 'plain error');
  const many = Array.from({ length: 30 }, (_, i) => ({ i }));
  const m2 = buildMigrationFailureMarker({ oldId: '1', newId: '2', startedAt: 10, error: new Error('boom'), rollbackReport: { ok: false, errors: many } });
  check('marker: errors sliced to 20', m2.rollback.errors.length === 20 && m2.rollbackIncomplete === true && m2.error === 'boom');
  const m3 = buildMigrationFailureMarker({ oldId: '1', newId: '2', startedAt: 10, error: new Error('x'), rollbackReport: { ok: true, errors: [] } });
  check('marker: ok report', m3.rollbackIncomplete === false);
  await saveMigrationFailureMarker('mk:test', m2);
  check('marker: saved', (await store.getJSON('mk:test', null))?.from === '1');
});

test('store redis branches: pipeline errors, null items and command success', async () => {
  const redis = await import(lib('store/redis.js'));
  await withRedis(async () => ({ ok: true, status: 200, json: async () => [{ result: 'v1' }, null, { result: null }] }), async () => {
    const out = await redis.redisPipeline([['GET', 'a'], ['GET', 'b'], ['GET', 'c']]);
    check('redis: pipeline maps results and null items', JSON.stringify(out) === JSON.stringify(['v1', null, null]));
    check('redis: redisCommand returns first result', (await redis.redisCommand(['GET', 'a'])) === 'v1');
  });
  await withRedis(async () => ({ ok: false, status: 503, text: async () => 'down' }), async () => {
    let msg = '';
    try { await redis.redisPipeline([['GET', 'a']]); } catch (e) { msg = String(e); }
    check('redis: non-ok response throws', /Redis HTTP 503/.test(msg), msg);
  });
  await withRedis(async () => ({ ok: true, status: 200, json: async () => ({ not: 'array' }) }), async () => {
    let msg = '';
    try { await redis.redisPipeline([['GET', 'a']]); } catch (e) { msg = String(e); }
    check('redis: non-array payload throws', /неожиданный ответ/.test(msg), msg);
  });
  await withRedis(async () => ({ ok: true, status: 200, json: async () => [{ error: 'WRONGTYPE' }] }), async () => {
    let msg = '';
    try { await redis.redisPipeline([['GET', 'a']]); } catch (e) { msg = String(e); }
    check('redis: item error throws', /Redis GET error: WRONGTYPE/.test(msg), msg);
  });
});

test('captcha metrics branches: local, distributed success, unknown kind and failures', async () => {
  const saved = snapshotEnv();
  const prevWarn = console.warn;
  console.warn = () => {};
  try {
    delete process.env.CAPTCHA_CLEANUP_DISTRIBUTED;
    metrics.resetCaptchaCleanupMetrics();
    check('metrics: local record', (await metrics.recordCaptchaCleanupMetric('published')) === 1 && metrics.getCaptchaCleanupMetrics().published === 1);
    check('metrics: local unknown kind', (await metrics.recordCaptchaCleanupMetric('other')) === 0);
    check('metrics: local read', (await metrics.readCaptchaCleanupMetrics()).published === 1);

    process.env.CAPTCHA_CLEANUP_DISTRIBUTED = '1';
    await withRedis(async () => redisOk([{ result: 5 }]), async () => {
      check('metrics: distributed INCR', (await metrics.recordCaptchaCleanupMetric('consumed')) === 1);
    });
    await withRedis(async (url, init) => {
      const cmds = JSON.parse(init.body);
      if (cmds[0][0] === 'GET') return redisOk(cmds.map((c) => ({ result: c[1].endsWith('published') ? '7' : '9' })));
      return redisOk(cmds.map(() => ({ result: 1 })));
    }, async () => {
      const read = await metrics.readCaptchaCleanupMetrics();
      check('metrics: distributed read', read.published === 7 && read.consumed === 9, JSON.stringify(read));
    });
    await withRedis(async () => { throw new Error('redis down'); }, async () => {
      check('metrics: distributed write failure ignored', (await metrics.recordCaptchaCleanupMetric('published')) === 2);
      const read = await metrics.readCaptchaCleanupMetrics();
      check('metrics: distributed read failure falls back', read.published === 2 && read.consumed === 1, JSON.stringify(read));
    });
  } finally {
    console.warn = prevWarn;
    restoreEnv(saved);
    metrics.resetCaptchaCleanupMetrics();
  }
});

test('ads lock and send-state branches', async () => {
  await store.kvDel(lock.ADS_LOCK_KEY);
  const token = await lock.acquireAdsLock(0);
  check('lock: acquire free', Boolean(token));
  await lock.releaseAdsLock(token);
  await lock.releaseAdsLock(null);
  await lock.refreshAdsLock(null);
  await store.kvSet(lock.ADS_LOCK_KEY, 'other', 60);
  check('lock: acquire busy returns null', (await lock.acquireAdsLock(0)) === null);
  check('lock: wait timeout returns null', (await lock.acquireAdsLock(120)) === null);
  await lock.refreshAdsLock('wrong-token');
  await store.kvDel(lock.ADS_LOCK_KEY);
  await withRedis(async () => { throw new Error('down'); }, async () => {
    await lock.releaseAdsLock('tok');
    await lock.refreshAdsLock('tok');
  });
  check('lock: errors swallowed', true);
  check('isLockTimeout', isLockTimeout({ code: LOCK_TIMEOUT_CODE }) && !isLockTimeout(new Error('x')));

  await sendState.saveSendResult(-9200, 'ad1', 'key1', { ok: false, error: 'e'.repeat(400), finishedAt: 0 });
  const partial = await sendState.getSendResult(-9200, 'ad1', 'key1');
  check('send-state: error sliced and ok false', partial.ok === false && partial.error.length === 300 && partial.messageId === null && partial.finishedAt > 0);
  await sendState.saveSendResult(-9200, 'ad1', 'key2', { ok: true, messageId: 42, finishedAt: 123 });
  check('send-state: ok saved', (await sendState.getSendResult(-9200, 'ad1', 'key2')).messageId === 42);
  check('send-state: empty key returns null', (await sendState.getSendResult(-9200, 'ad1', '')) === null);
  await sendState.clearSendResult(-9200, 'ad1', '');
  await withRedis(async () => { throw new Error('down'); }, async () => {
    await sendState.clearSendResult(-9200, 'ad1', 'key1');
  });
  check('send-state: clear failure ignored', true);
});

test('auth secrets and session branches', async () => {
  const saved = snapshotEnv();
  try {
    delete process.env.ADMIN_PASSWORD;
    process.env.ADMIN_IDS = '123456';
    await store.kvDel('app:config');
    check('checkPassword: nothing configured -> false', (await secrets.checkPassword('x')) === false);
    process.env.ADMIN_PASSWORD = 'envpassword123';
    check('checkPassword: env password ok', (await secrets.checkPassword('envpassword123')) === true);
    check('checkPassword: env password wrong', (await secrets.checkPassword('nope')) === false);

    const req = (headers = {}, url = 'https://example.test/') => new Request(url, { headers });
    check('getRequestSecret: bearer', secrets.getRequestSecret(req({ authorization: 'Bearer tok123' })) === 'tok123');
    check('getRequestSecret: cron header', secrets.getRequestSecret(req({ 'x-cron-secret': 'cron123' })) === 'cron123');
    check('getRequestSecret: setup header', secrets.getRequestSecret(req({ 'x-setup-secret': 'setup123' })) === 'setup123');
    check('getRequestSecret: query secret ignored', secrets.getRequestSecret(req({}, 'https://example.test/?secret=q123')) === '');
    check('getRequestSecret: none', secrets.getRequestSecret(req()) === '');
    check('getRequestSecret: x-cron-secret takes priority over Authorization', secrets.getRequestSecret(req({ authorization: 'Bearer legacyTok', 'x-cron-secret': 'cronTok' })) === 'cronTok');
    check('checkSharedSecret: not configured', (await secrets.checkSharedSecret('x')) === false);
    check('publicUser: null', secrets.publicUser(null) === null);
    const pu = secrets.publicUser({ uid: 1, name: 'A', global: true, via: 'password' });
    check('publicUser: fields', pu.id === 1 && pu.name === 'A' && pu.global === true && pu.via === 'password');

    const payload = sessionToken.makeSession({ uid: 5, name: '', via: 'telegram', authVersion: 1 });
    check('makeSession: defaults', payload.name === t('ru', 'common.user') && payload.via === 'telegram' && payload.av === 1);
    const serialized = sessionToken.serializeSessionCookie(payload);
    check('serializeSessionCookie: has cookie attrs', serialized.startsWith('asb_session=') && serialized.includes('HttpOnly'));
    check('clearSessionCookie: max-age 0', sessionToken.clearSessionCookie().includes('Max-Age=0'));
    check('parseCookies: malformed percent and missing =', JSON.stringify(sessionToken.parseCookies('a=%E0%A4%A; bad; b=2')) === JSON.stringify({ a: '%E0%A4%A', b: '2' }));
    check('readSessionPayload: null/garbage', sessionToken.readSessionPayload('') === null && sessionToken.readSessionPayload('a') === null && sessionToken.readSessionPayload('a.b') === null);
  } finally {
    restoreEnv(saved);
  }
});

test('session revoke branches: fail-closed/open, cache ttl, revokeSession validation', async () => {
  const saved = snapshotEnv();
  const prevWarn = console.warn;
  console.warn = () => {};
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    const bakUrl = process.env.KV_REST_API_URL;
    const bakTok = process.env.KV_REST_API_TOKEN;
    // no redis configured => memory store works
    check('revoked: not revoked initially', (await revoke.isSessionRevoked('sid-x', { fresh: true })) === false);
    check('revoked: invalid session', (await revoke.revokeSession(null)) === false && (await revoke.revokeSession({ sid: 's', exp: 'x' })) === false);
    const live = { sid: 'sid-live', exp: Date.now() + 120000 };
    check('revoked: revoke and check', (await revoke.revokeSession(live)) === true && (await revoke.isSessionRevoked('sid-live', { fresh: true })) === true);
    check('revoked: short exp minimum ttl', (await revoke.revokeSession({ sid: 'sid-short', exp: Date.now() + 1000 })) === true);

    // env TTL parsing branches
    process.env.SESSION_REVOKE_CACHE_TTL_MS = 'abc';
    check('revoked: invalid cache ttl falls back', (await revoke.isSessionRevoked('sid-neg-1')) === false);
    process.env.SESSION_REVOKE_CACHE_TTL_MS = '0';
    check('revoked: zero cache ttl disables negative cache', (await revoke.isSessionRevoked('sid-neg-2')) === false);
    process.env.SESSION_REVOKE_CACHE_TTL_MS = '9999999';
    check('revoked: clamped ttl still works', (await revoke.isSessionRevoked('sid-neg-3')) === false);
    delete process.env.SESSION_REVOKE_CACHE_TTL_MS;

    // fail-closed and fail-open with broken redis
    await withRedis(async () => { throw new Error('redis down'); }, async () => {
      delete process.env.SESSION_REVOKE_FAIL_CLOSED;
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      check('revoked: production defaults fail-closed', (await revoke.isSessionRevoked('sid-fc-1', { fresh: true })) === true);
      process.env.SESSION_REVOKE_FAIL_CLOSED = '0';
      check('revoked: explicit fail-open', (await revoke.isSessionRevoked('sid-fo-1', { fresh: true })) === false);
      process.env.SESSION_REVOKE_FAIL_CLOSED = '1';
      check('revoked: explicit fail-closed', (await revoke.isSessionRevoked('sid-fc-2', { fresh: true })) === true);
      process.env.NODE_ENV = prevNodeEnv;
      delete process.env.SESSION_REVOKE_FAIL_CLOSED;
    });
    void bakUrl; void bakTok;
  } finally {
    console.warn = prevWarn;
    restoreEnv(saved);
  }
});

test('sandbox trust branches and mapLimit/cleanup', async () => {
  const saved = snapshotEnv();
  try {
    await store.kvDel('trust:-9300:1');
    check('trust: missing -> null', (await trust.getTrust(-9300, 1)) === null);
    const rec = await trust.startTrust(-9300, 1);
    check('trust: start new', rec.count === 0 && rec.trusted === false);
    const existing = await trust.startTrust(-9300, 1);
    check('trust: start existing returns stored', existing.createdAt === rec.createdAt);
    await trust.saveTrust(-9300, 1, { ...rec, trusted: true });
    check('trust: trusted saved', (await trust.getTrust(-9300, 1)).trusted === true);
    check('startTrustForNewMember: disabled', (await trust.startTrustForNewMember(-9300, { id: 2 }, { sandbox: { enabled: false } })) === null);
    check('startTrustForNewMember: bot', (await trust.startTrustForNewMember(-9300, { id: 2, is_bot: true }, { sandbox: { enabled: true } })) === null);
    check('startTrustForNewMember: trusted', (await trust.startTrustForNewMember(-9300, { id: 2 }, { sandbox: { enabled: true }, trustedUsers: ['2'] })) === null);
    process.env.ADMIN_IDS = '777';
    check('startTrustForNewMember: admin skipped', (await trust.startTrustForNewMember(-9300, { id: 777 }, { sandbox: { enabled: true }, trustedUsers: [] })) === null);
    delete process.env.ADMIN_IDS;
    const prevApi = globalThis.__asbApi;
    const prevToken = globalThis.__asbApiToken;
    globalThis.__asbApi = { getChatMember: async () => ({ status: 'member' }) };
    globalThis.__asbApiToken = '123:test';
    await store.kvDel('member:-9300:3');
    const t2 = await trust.startTrustForNewMember(-9300, { id: 3 }, { sandbox: { enabled: true }, trustedUsers: [] });
    if (prevApi === undefined) delete globalThis.__asbApi; else globalThis.__asbApi = prevApi;
    if (prevToken === undefined) delete globalThis.__asbApiToken; else globalThis.__asbApiToken = prevToken;
    check('startTrustForNewMember: regular user starts trust', t2?.trusted === false);
    await trust.advanceTrust({ chatId: -9300, user: { id: 3 }, settings: { sandbox: { messagesToTrust: 2 } }, trust: t2 });
    check('advanceTrust: increments', (await trust.getTrust(-9300, 3)).count === 1);
    await trust.advanceTrust({ chatId: -9300, user: { id: 3 }, settings: { sandbox: { messagesToTrust: 2 } }, trust: t2 });
    check('advanceTrust: becomes trusted', (await trust.getTrust(-9300, 3)).trusted === true);
    await withRedis(async () => { throw new Error('down'); }, async () => {
      await trust.advanceTrust({ chatId: -9300, user: { id: 3 }, settings: { sandbox: { messagesToTrust: 2 } }, trust: t2 });
    });
    check('advanceTrust: save failure swallowed', true);

    check('mapLimit: empty and results order', JSON.stringify(await mapLimit([], 2, async (x) => x)) === '[]' &&
      JSON.stringify(await mapLimit([3, 1, 2], 0, async (x) => x * 2)) === '[6,2,4]');
    check('mapLimit: null items', JSON.stringify(await mapLimit(null, 2, async (x) => x)) === '[]');

    check('cleanup: missing map -> 0', (await cleanup.releasePendingCaptchaUsers(-9301)) === 0);
    await store.setJSON('captchas:-9301', { abc: {}, 0: {}, '-1': {} });
    check('cleanup: no numeric positive ids -> 0', (await cleanup.releasePendingCaptchaUsers(-9301)) === 0);
    await store.setJSON('captchas:-9301', { abc: {} });
    check('cleanup: only invalid ids -> 0', (await cleanup.releasePendingCaptchaUsers(-9301)) === 0);
    await store.setJSON('captchas:-9302', { 5: {}, 6: {} });
    const api = { getChat: async () => { throw new Error('no chat'); }, restrictChatMember: async () => true };
    check('cleanup: restores pending users', (await cleanup.releasePendingCaptchaUsers(-9302, { api })) === 2);
    const apiFail = { getChat: async () => { throw new Error('no chat'); }, restrictChatMember: async () => { throw new Error('denied'); } };
    check('cleanup: failed restore counted as 0', (await cleanup.releasePendingCaptchaUsers(-9302, { api: apiFail })) === 0);
  } finally {
    restoreEnv(saved);
  }
});

test('branch lift: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL BRANCH LIFT TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
