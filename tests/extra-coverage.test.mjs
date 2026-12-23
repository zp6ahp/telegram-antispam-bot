import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example.vercel.app';
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const panel = await import(lib('bot/helpers/panel.js'));
const telegramApi = await import(lib('telegram/api.js'));
const { handleChatMigration } = await import(lib('bot/messages/migration.js'));
const { logEvent } = await import(lib('moderation/event-log.js'));
const access = await import(lib('auth/access.js'));
const cleanupCache = await import(lib('captcha/cleanup-cache.js'));
const captchaMetrics = await import(lib('captcha/metrics.js'));
const { cleanupExpiredCaptchasIfNeeded } = await import(lib('captcha/lazy-cleanup.js'));
const { runCaptchaCron } = await import(lib('cron/run-captcha-cron.js'));
const heartbeat = await import(lib('ads/cron-heartbeat.js'));
const { isSessionRevoked } = await import(lib('auth/session-revoke.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const apiCalls = [];
const mockApi = {
  sendMessage: async (chatId, text, options) => {
    apiCalls.push(['sendMessage', chatId, text, options]);
    return { message_id: 1 };
  },
  getChatMember: async (chatId, userId) => ({ status: 'member', custom_title: '' }),
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

function ctxFor({ chatId = -9300, userId = 100, type = 'supergroup', text = '', me = { username: 'test_bot' } } = {}) {
  return {
    api: mockApi,
    chat: { id: chatId, type, title: 'Panel Chat' },
    from: { id: userId, first_name: 'User', username: 'user' },
    msg: { message_id: 10 },
    me,
  };
}

test('extra coverage: panel, telegram api, migration, event-log, access, cleanup, cron, heartbeat', async () => {
  // --- bot/helpers/panel.js ---
  {
    apiCalls.length = 0;
    const ctx = ctxFor({ chatId: -9301 });
    await panel.openChatPanel(ctx);
    const call = apiCalls.find((c) => c[0] === 'sendMessage');
    check('panel: openChatPanel sends t.me start link', call?.[3]?.reply_markup?.inline_keyboard?.[0]?.[0]?.url === 'https://t.me/test_bot?start=admin', JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await panel.openChatPanel(ctxFor({ me: null }));
    check('panel: openChatPanel handles missing username', apiCalls.some((c) => /Не удалось определить username/.test(c[2])));

    const prevAppUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    apiCalls.length = 0;
    await panel.openChatPanel(ctxFor());
    check('panel: openChatPanel handles missing APP_URL', apiCalls.some((c) => /Веб-панель недоступна/.test(c[2])));
    await panel.openAdminPanelPrivate(ctxFor({ chatId: 100, type: 'private' }));
    check('panel: openAdminPanelPrivate handles missing APP_URL', apiCalls.some((c) => /не задан публичный адрес/i.test(c[2])));
    process.env.APP_URL = prevAppUrl;

    // Глобальный админ: web_app + кнопка браузера
    process.env.ADMIN_IDS = '100';
    apiCalls.length = 0;
    await panel.openAdminPanelPrivate(ctxFor({ chatId: 100, userId: 100, type: 'private' }));
    const globalCall = apiCalls.find((c) => c[0] === 'sendMessage');
    const globalKb = globalCall?.[3]?.reply_markup?.inline_keyboard || [];
    check('panel: openAdminPanelPrivate global admin keyboard', globalKb[0]?.[0]?.web_app?.url === 'https://asb.example.vercel.app/admin' && globalKb[1]?.[0]?.url === 'https://asb.example.vercel.app/admin', JSON.stringify(globalKb));
    delete process.env.ADMIN_IDS;

    // Не-глобальный без доступных чатов
    apiCalls.length = 0;
    await panel.openAdminPanelPrivate(ctxFor({ chatId: 200, userId: 200, type: 'private' }));
    check('panel: non-admin without chats denied', apiCalls.some((c) => /нет прав администратора/i.test(c[2])));

    // Не-глобальный админ чата
    const chatId = -9302;
    await chatdata.saveChatInfo({ id: chatId, title: 'Panel Admin Chat', type: 'supergroup' }, { active: true });
    await store.kvDel(`member:${chatId}:201`);
    const origGetMember = mockApi.getChatMember;
    mockApi.getChatMember = async (cId, uId) => ({ status: Number(uId) === 201 ? 'administrator' : 'member', custom_title: '' });
    apiCalls.length = 0;
    await panel.openAdminPanelPrivate(ctxFor({ chatId: 201, userId: 201, type: 'private' }));
    const chatAdminCall = apiCalls.find((c) => c[0] === 'sendMessage');
    check('panel: chat admin gets web_app button', chatAdminCall?.[3]?.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url === 'https://asb.example.vercel.app/admin', JSON.stringify(apiCalls));
    mockApi.getChatMember = origGetMember;
  }

  // --- telegram/api.js ---
  {
    const tgOk = await telegramApi.tg(async () => 42);
    const tgSyncThrow = await telegramApi.tg(() => { throw new Error('sync'); });
    const tgReject = await telegramApi.tg(Promise.reject(new Error('reject')));
    check('tg: handles promise/function/sync throw/reject', tgOk.ok === true && tgOk.result === 42 && tgSyncThrow.ok === false && /sync/.test(tgSyncThrow.error) && tgReject.ok === false && /reject/.test(tgReject.error));

    const prevToken = process.env.BOT_TOKEN;
    delete globalThis.__asbApi;
    delete globalThis.__asbApiToken;
    const api1 = await telegramApi.getApi();
    const api2 = await telegramApi.getApi();
    check('getApi: returns cached instance for same token', api1 === api2 && typeof api1.sendMessage === 'function');
    process.env.BOT_TOKEN = '456:other';
    const api3 = await telegramApi.getApi();
    check('getApi: new instance on token change', api3 !== api1);
    process.env.BOT_TOKEN = prevToken;
    delete globalThis.__asbApi;
    delete globalThis.__asbApiToken;
    try {
      process.env.BOT_TOKEN = '';
      let missingErr = null;
      try { await telegramApi.getApi(); } catch (e) { missingErr = e; }
      check('getApi: throws without token', /Токен бота не задан/.test(String(missingErr)));
    } finally {
      process.env.BOT_TOKEN = prevToken;
    }

    const sent = [];
    const localApi = { sendMessage: async (c, t, o) => { sent.push([c, t, o]); return { message_id: 5 }; } };
    const r1 = await telegramApi.sendHtml(localApi, -1, '<b>hi</b>');
    const r2 = await telegramApi.sendNotice(localApi, -1, '<b>silent</b>', { silentMode: true });
    const r3 = await telegramApi.sendNotice(localApi, -1, '<b>notice</b>', { silentMode: false });
    check('sendHtml/sendNotice behavior', r1?.message_id === 5 && r2 === null && r3?.message_id === 5 && sent.length === 2 && sent[0][2].parse_mode === 'HTML', JSON.stringify(sent));
    globalThis.__asbApi = mockApi;
    globalThis.__asbApiToken = '123:test';
  }

  // --- bot/messages/migration.js ---
  {
    const oldId = -9310;
    const newId = -9311;
    await chatdata.saveChatInfo({ id: oldId, title: 'Migrate Handler', type: 'group' }, { active: true });
    apiCalls.length = 0;
    await handleChatMigration({ id: oldId, title: 'Migrate Handler', type: 'group' }, newId);
    check('handleChatMigration: migrates and notifies new chat', (await chatdata.getChatInfo(newId))?.title === 'Migrate Handler' && (await chatdata.getChatInfo(oldId)) === null && apiCalls.some((c) => c[0] === 'sendMessage' && c[1] === newId && /перенесены автоматически/.test(c[2])), JSON.stringify(apiCalls));
    const sameChatId = -9312;
    await chatdata.saveChatInfo({ id: sameChatId, title: 'Same', type: 'group' }, { active: true });
    let threw = false;
    try {
      await handleChatMigration({ id: sameChatId, title: 'Same', type: 'group' }, sameChatId);
    } catch {
      threw = true;
    }
    check('handleChatMigration: errors are caught', threw === false && (await chatdata.getChatInfo(sameChatId))?.title === 'Same');
  }

  // --- moderation/event-log.js ---
  {
    const chatId = -9320;
    const settings = sanitizeSettings({ logChannelId: '-100999' });
    apiCalls.length = 0;
    const saved = await logEvent({
      api: mockApi,
      chatId,
      chatTitle: 'Log Chat',
      settings,
      entry: { type: 'delete', userId: 1, userName: 'U', reason: 'spam' },
    });
    const channelCall = apiCalls.find((c) => c[0] === 'sendMessage' && c[1] === '-100999');
    check('logEvent: saves log and sends to log channel', Boolean(saved) && (await chatdata.getLogs(chatId)).length === 1 && channelCall?.[2]?.includes('Удалено сообщение') && channelCall?.[3]?.parse_mode === 'HTML', JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await logEvent({ api: mockApi, chatId, chatTitle: 'Log Chat', settings: sanitizeSettings({}), entry: { type: 'warn', reason: 'x' } });
    check('logEvent: no channel when logChannelId empty', apiCalls.length === 0);

    const brokenApi = { sendMessage: async () => { throw new Error('channel down'); } };
    const saved2 = await logEvent({ api: brokenApi, chatId, chatTitle: 'Log Chat', settings, entry: { type: 'warn', reason: 'y' } });
    check('logEvent: channel failure does not throw', Boolean(saved2) && (await chatdata.getLogs(chatId)).length === 3);
  }

  // --- auth/access.js ---
  {
    const unauth = await access.getChatAccess(null, '-1');
    check('getChatAccess: unauthenticated', unauth.ok === false && unauth.reason === 'unauthenticated');

    const cMissing = await access.getChatAccess({ uid: 300, global: false }, '-93999');
    check('getChatAccess: not_found', cMissing.ok === false && cMissing.reason === 'not_found');

    const inactiveId = -9330;
    await chatdata.saveChatInfo({ id: inactiveId, title: 'Inactive', type: 'group' }, { active: false });
    const cInactive = await access.getChatAccess({ uid: 300, global: false }, String(inactiveId));
    check('getChatAccess: inactive', cInactive.ok === false && cInactive.reason === 'inactive');

    const activeId = -9331;
    await chatdata.saveChatInfo({ id: activeId, title: 'Active', type: 'group' }, { active: true });
    await store.kvDel(`member:${activeId}:301`);
    const origGetMember = mockApi.getChatMember;
    mockApi.getChatMember = async (cId, uId) => {
      if (Number(uId) === 301) return { status: 'administrator', custom_title: '' };
      if (Number(uId) === 302) return { status: 'member', custom_title: '' };
      throw new Error('telegram down');
    };
    const cAdmin = await access.getChatAccess({ uid: 301, global: false }, String(activeId));
    const cForbidden = await access.getChatAccess({ uid: 302, global: false }, String(activeId));
    const cUnknown = await access.getChatAccess({ uid: 303, global: false }, String(activeId));
    check('getChatAccess: admin/forbidden/unknown', cAdmin.ok === true && cForbidden.reason === 'forbidden' && cUnknown.reason === 'unknown', JSON.stringify({ cAdmin, cForbidden, cUnknown }));

    // getAccessibleChats: глобальный видит все, сортировка active→inactive
    const globalChats = await access.getAccessibleChats({ uid: 1, global: true });
    const gIds = globalChats.map((c) => c.id);
    check('getAccessibleChats: global sees active before inactive', gIds.indexOf(activeId) < gIds.indexOf(inactiveId));

    // Не-глобальный: админ + unknown с флагом accessUnknown, inactive/forbidden скрыты
    const nonGlobalChats = await access.getAccessibleChats({ uid: 301, global: false });
    const adminSees = nonGlobalChats.find((c) => c.id === activeId);
    check('getAccessibleChats: non-global admin sees active chat', Boolean(adminSees) && !adminSees.accessUnknown);
    const unknownChats = await access.getAccessibleChats({ uid: 303, global: false });
    const unknownSees = unknownChats.find((c) => c.id === activeId);
    check('getAccessibleChats: unknown chat marked accessUnknown', unknownSees?.accessUnknown === true && !unknownChats.some((c) => c.id === inactiveId));
    mockApi.getChatMember = origGetMember;
  }

  // --- captcha cleanup cache + lazy cleanup ---
  {
    cleanupCache.clearCaptchaCleanupCache();
    check('captcha cleanup cache: mark/check/invalidate', cleanupCache.shouldCheckCaptchaCleanup(-9340) === true);
    cleanupCache.markCaptchaCleanupChecked(-9340, Date.now() + 5000);
    check('captcha cleanup cache: marked chat skipped', cleanupCache.shouldCheckCaptchaCleanup(-9340) === false);
    cleanupCache.invalidateCaptchaCleanupCache(-9340);
    check('captcha cleanup cache: invalidate resets', cleanupCache.shouldCheckCaptchaCleanup(-9340) === true);

    const lazyChat = { id: -9341, title: 'Lazy' };
    await store.kvDel(`captchas:${lazyChat.id}`);
    cleanupCache.clearCaptchaCleanupCache();
    let lazyCalls = 0;
    const processExpired = async ({ settings, chatId }) => {
      lazyCalls++;
      return settings && chatId ? 2 : 0;
    };
    const r1 = await cleanupExpiredCaptchasIfNeeded({ chat: lazyChat, api: { token: 'x' }, processExpired });
    const r2 = await cleanupExpiredCaptchasIfNeeded({ chat: lazyChat, api: { token: 'x' }, processExpired });
    check('lazy cleanup: empty map caches skip without calling processor', r1 === 0 && r2 === 0 && lazyCalls === 0 && cleanupCache.shouldCheckCaptchaCleanup(lazyChat.id) === false, JSON.stringify({ r1, r2, lazyCalls }));

    await store.setJSON(`captchas:${lazyChat.id}`, { 9001: { exp: Date.now() - 1000, name: 'U' } });
    cleanupCache.invalidateCaptchaCleanupCache(lazyChat.id);
    const r3 = await cleanupExpiredCaptchasIfNeeded({ chat: lazyChat, api: { token: 'x' }, processExpired });
    check('lazy cleanup: expired map calls processor', r3 === 2 && lazyCalls === 1, JSON.stringify({ r3, lazyCalls }));
    await store.kvDel(`captchas:${lazyChat.id}`);

    // Распределённая инвалидация через Redis (при CAPTCHA_CLEANUP_DISTRIBUTED=1).
    process.env.CAPTCHA_CLEANUP_DISTRIBUTED = '1';
    cleanupCache.clearCaptchaCleanupCache();
    captchaMetrics.resetCaptchaCleanupMetrics();
    await cleanupCache.publishCaptchaCleanupInvalidation(-9342);
    cleanupCache.markCaptchaCleanupChecked(-9342, Date.now() + 10000);
    const consumed1 = await cleanupCache.consumeCaptchaCleanupInvalidation(-9342);
    const consumed2 = await cleanupCache.consumeCaptchaCleanupInvalidation(-9342);
    const invMetrics = captchaMetrics.getCaptchaCleanupMetrics();
    check('captcha cleanup distributed: invalidation published and consumed once', cleanupCache.shouldCheckCaptchaCleanup(-9342) === false && consumed1 === true && consumed2 === false && invMetrics.published >= 1 && invMetrics.consumed >= 1, JSON.stringify({ consumed1, consumed2, invMetrics }));

    const distChat = { id: -9343, title: 'Dist' };
    await store.setJSON(`captchas:${distChat.id}`, { 9002: { exp: Date.now() - 1000, name: 'U' } });
    await cleanupCache.publishCaptchaCleanupInvalidation(distChat.id);
    cleanupCache.markCaptchaCleanupChecked(distChat.id, Date.now() + 10000);
    let distCalls = 0;
    const distRes = await cleanupExpiredCaptchasIfNeeded({
      chat: distChat,
      api: { token: 'x' },
      processExpired: async () => { distCalls++; return 1; },
    });
    check('lazy cleanup: distributed invalidation overrides local cache', distRes === 1 && distCalls === 1, JSON.stringify({ distRes, distCalls }));
    delete process.env.CAPTCHA_CLEANUP_DISTRIBUTED;
    await store.kvDel(`captchas:${distChat.id}`);

    // Распределённая инвалидация с реальным Redis-mock (проверка ключа и метрик)
    const origFetch = globalThis.fetch;
    try {
      process.env.CAPTCHA_CLEANUP_DISTRIBUTED = '1';
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 't';
      const kv = new Map();
      const redisCmds = [];
      globalThis.fetch = async (url, init) => {
        const [cmd] = JSON.parse(init.body);
        redisCmds.push(cmd);
        let result = null;
        if (cmd[0] === 'SET') { kv.set(cmd[1], String(cmd[2])); result = 'OK'; }
        else if (cmd[0] === 'GET') result = kv.has(cmd[1]) ? kv.get(cmd[1]) : null;
        else if (cmd[0] === 'DEL') result = kv.delete(cmd[1]) ? 1 : 0;
        else if (cmd[0] === 'INCR') {
          result = (Number(kv.get(cmd[1])) || 0) + 1;
          kv.set(cmd[1], String(result));
        } else if (cmd[0] === 'EXPIRE') {
          result = 1;
        }
        return { ok: true, status: 200, json: async () => [{ result }] };
      };
      cleanupCache.clearCaptchaCleanupCache();
      captchaMetrics.resetCaptchaCleanupMetrics();
      const distId = -9344;
      await cleanupCache.publishCaptchaCleanupInvalidation(distId);
      const setCmd = redisCmds.find((c) => c[0] === 'SET' && c[1] === `captcha:cleanup:invalidate:${distId}`);
      const afterPublish = captchaMetrics.getCaptchaCleanupMetrics();
      const consumed1 = await cleanupCache.consumeCaptchaCleanupInvalidation(distId);
      const consumed2 = await cleanupCache.consumeCaptchaCleanupInvalidation(distId);
      const afterConsume = captchaMetrics.getCaptchaCleanupMetrics();
      const redisMetrics = await captchaMetrics.readCaptchaCleanupMetrics();
      const pubKey = captchaMetrics.captchaMetricsKey('published');
      const consKey = captchaMetrics.captchaMetricsKey('consumed');
      const keyDay1 = captchaMetrics.captchaMetricsKey('published', Date.UTC(2026, 0, 1));
      const keyDay2 = captchaMetrics.captchaMetricsKey('published', Date.UTC(2026, 0, 2));
      check(
        'captcha cleanup distributed Redis mock: key published with TTL and consumed once',
        Boolean(setCmd) && setCmd.includes('EX') && !kv.has(`captcha:cleanup:invalidate:${distId}`) && consumed1 === true && consumed2 === false && afterPublish.published === 1 && afterConsume.consumed === 1 && redisMetrics.published === 1 && redisMetrics.consumed === 1 && redisCmds.some((c) => c[0] === 'GET' && c[1] === `captcha:cleanup:invalidate:${distId}`) && redisCmds.some((c) => c[0] === 'DEL' && c[1] === `captcha:cleanup:invalidate:${distId}`) && redisCmds.some((c) => c[0] === 'INCR' && c[1] === pubKey) && redisCmds.some((c) => c[0] === 'INCR' && c[1] === consKey) && redisCmds.some((c) => c[0] === 'EXPIRE' && c[1] === pubKey && Number(c[2]) === captchaMetrics.CAPTCHA_METRICS_TTL_SEC) && redisCmds.some((c) => c[0] === 'EXPIRE' && c[1] === consKey && Number(c[2]) === captchaMetrics.CAPTCHA_METRICS_TTL_SEC) && keyDay1 !== keyDay2 && /^captcha:cleanup:metrics:2026-01-01:published$/.test(keyDay1),
        JSON.stringify({ setCmd, kv: [...kv.entries()], consumed1, consumed2, afterPublish, afterConsume, redisMetrics, pubKey, consKey, keyDay1, keyDay2, redisCmds })
      );
    } finally {
      delete process.env.CAPTCHA_CLEANUP_DISTRIBUTED;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      globalThis.fetch = origFetch;
    }
  }

  // --- captcha metrics: локальный счётчик без распределённого режима ---
  {
    delete process.env.CAPTCHA_CLEANUP_DISTRIBUTED;
    captchaMetrics.resetCaptchaCleanupMetrics();
    await captchaMetrics.recordCaptchaCleanupMetric('published');
    const n1 = await captchaMetrics.recordCaptchaCleanupMetric('published');
    const n2 = await captchaMetrics.recordCaptchaCleanupMetric('consumed');
    const localMetrics = await captchaMetrics.readCaptchaCleanupMetrics();
    check('captcha metrics: local fallback increments without Redis', n1 === 2 && n2 === 1 && localMetrics.published === 2 && localMetrics.consumed === 1, JSON.stringify({ n1, n2, localMetrics }));
    captchaMetrics.resetCaptchaCleanupMetrics();
    check('captcha metrics: reset clears local counters', captchaMetrics.getCaptchaCleanupMetrics().published === 0 && captchaMetrics.getCaptchaCleanupMetrics().consumed === 0);
  }

  // --- cron service: изоляция чатов ---
  {
    const goodId = -9350;
    const badId = -9351;
    const inactiveId = -9352;
    await chatdata.saveChatInfo({ id: goodId, title: 'Good', type: 'supergroup' }, { active: true });
    await chatdata.saveChatInfo({ id: badId, title: 'Bad', type: 'supergroup' }, { active: true });
    await chatdata.saveChatInfo({ id: inactiveId, title: 'Inactive', type: 'supergroup' }, { active: false });
    const seen = [];
    const result = await runCaptchaCron({
      api: { fake: true },
      processExpired: async ({ chatId }) => {
        seen.push(Number(chatId));
        if (Number(chatId) === badId) throw new Error('chat boom');
        if (Number(chatId) === goodId) return 2;
        return 0;
      },
    });
    check('runCaptchaCron: failing chat isolated, others processed', result.ok === true && result.processed === 2 && result.details.some((d) => d.chatId === goodId && d.processed === 2) && result.errors?.some((e) => e.chatId === badId && /chat boom/.test(e.error)) && !seen.includes(inactiveId), JSON.stringify({ result, seen }));
  }

  // --- heartbeat: recovered/skipped totals и алерт серии skipped ---
  {
    await store.kvDel('cron:ads:last');
    const h1 = await heartbeat.recordCronHeartbeat({ sent: 1, skipped: 1, recovered: 1 });
    const h2 = await heartbeat.recordCronHeartbeat({ skipped: 1 });
    const h3 = await heartbeat.recordCronHeartbeat({ skipped: 1 });
    check('heartbeat: consecutive skipped triggers alert', h1.consecutiveSkipped === 1 && h2.consecutiveSkipped === 2 && h3.consecutiveSkipped === 3 && /Пропущено дублей подряд: 3/.test(h3.alert) && h3.skippedTotal === 3 && h3.recoveredTotal === 1, JSON.stringify({ h1, h2, h3 }));
    const h4 = await heartbeat.recordCronHeartbeat({ locked: true, skipped: 5 });
    check('heartbeat: locked run preserves skipped streak', h4.consecutiveSkipped === 3 && /Пропущено дублей/.test(h4.alert) && h4.skipped === 0, JSON.stringify(h4));
    const h5 = await heartbeat.recordCronHeartbeat({ recovered: 2 });
    check('heartbeat: successful run resets streak and accumulates recovered', h5.consecutiveSkipped === 0 && h5.alert === '' && h5.recoveredTotal === 3 && h5.recovered === 2, JSON.stringify(h5));
  }

  // --- session fail-closed ---
  {
    const origFetch = globalThis.fetch;
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 't';
      globalThis.fetch = async () => { throw new Error('redis down'); };
      process.env.SESSION_REVOKE_FAIL_CLOSED = '1';
      const closed = await isSessionRevoked('sid-closed', { fresh: true });
      process.env.SESSION_REVOKE_FAIL_CLOSED = '0';
      const open = await isSessionRevoked('sid-open', { fresh: true });
      delete process.env.SESSION_REVOKE_FAIL_CLOSED;
      process.env.NODE_ENV = 'production';
      const prodClosed = await isSessionRevoked('sid-prod', { fresh: true });
      check('session revoke: fail-closed flag and production default', closed === true && open === false && prodClosed === true, JSON.stringify({ closed, open, prodClosed }));
    } finally {
      delete process.env.SESSION_REVOKE_FAIL_CLOSED;
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      globalThis.fetch = origFetch;
    }
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL EXTRA COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
