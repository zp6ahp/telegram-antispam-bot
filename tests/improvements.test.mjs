import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.CAS_API_KEY = 'cas-key-123456';
process.env.APP_URL = 'https://asb.example.vercel.app';
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const sandbox = await import(lib('sandbox.js'));
const telegram = await import(lib('telegram.js'));
const runtimeConfig = await import(lib('runtime-config.js'));
const captcha = await import(lib('captcha.js'));
const ads = await import(lib('ads.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const { ALLOWED_UPDATES } = await import(lib('webhook-setup.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('improvements suite', async () => {
  // --- edited_message subscribed ---
  check('webhook subscribes to edited_message', ALLOWED_UPDATES.includes('edited_message'));

  // --- getMemberCached: API errors are cached only briefly ---
  let memberCalls = 0;
  globalThis.__asbApi = {
    getChatMember: async () => {
      memberCalls++;
      throw new Error('network down');
    },
  };
  globalThis.__asbApiToken = '123:test';
  const memberErr = await telegram.getMemberCached(-8100, 555);
  const errTtl = globalThis.__asbMemory.kv.get('member:-8100:555').exp - Date.now();
  check('member cache: failed status unknown', memberErr.status === 'unknown');
  check('member cache: error TTL short (<= 15s)', errTtl > 0 && errTtl <= 15000, `ttl=${errTtl}`);
  await telegram.getMemberCached(-8100, 555);
  check('member cache: error result reused from short cache', memberCalls === 1, `calls=${memberCalls}`);

  let okCalls = 0;
  globalThis.__asbApi = {
    getChatMember: async () => {
      okCalls++;
      return { status: 'member', custom_title: '' };
    },
  };
  const memberOk = await telegram.getMemberCached(-8101, 555);
  const okTtl = globalThis.__asbMemory.kv.get('member:-8101:555').exp - Date.now();
  check('member cache: success cached ~5min', memberOk.status === 'member' && okTtl > 4 * 60 * 1000 && okTtl <= 6 * 60 * 1000, `ttl=${okTtl}`);
  await telegram.getMemberCached(-8101, 555);
  check('member cache: success reused', okCalls === 1, `calls=${okCalls}`);

  // --- updateSystemConfig: unreadable secrets are not wiped silently ---
  await store.setJSON('app:config', {
    version: 1,
    updatedAt: 1,
    updatedBy: 'test',
    adminIds: [],
    adminIdsConfigured: true,
    appUrl: '',
    botUsername: '',
    botId: 0,
    authVersion: 1,
    secrets: { v: 1, iv: 'bad', tag: 'bad', data: 'bad' },
  });
  let upd = await runtimeConfig.updateSystemConfig({ appUrl: 'https://new.example' }, { updatedBy: 'test' });
  check('secrets unreadable: non-secret save refused', upd.ok === false && /секрет/i.test(upd.error || ''), JSON.stringify(upd));
  const docBefore = await store.getJSON('app:config', null);
  check('secrets unreadable: old blob untouched', docBefore?.secrets?.data === 'bad');

  upd = await runtimeConfig.updateSystemConfig(
    { botToken: '123:test', webhookSecret: 'secret_12345678', newPassword: 'password123' },
    { updatedBy: 'test' }
  );
  check('secrets unreadable: reset with new secrets allowed', upd.ok === true && upd.secretsReset === true && upd.passwordChanged === true, JSON.stringify(upd));
  const fresh = await runtimeConfig.getConfig();
  check('secrets reset: new secrets readable', fresh.botToken === '123:test' && fresh.webhookSecret === 'secret_12345678' && fresh.adminPasswordSet === true);
  await store.kvDel('app:config');

  // --- captcha: welcome single-pass placeholders ---
  const sent = [];
  const mockApi = {
    sendMessage: async (chatId, text, options) => {
      sent.push({ chatId, text, options });
      return { message_id: 1001 };
    },
  };
  const welcomeSettings = sanitizeSettings({
    welcome: { enabled: true, text: 'Привет, {name}! Чат: {chat}. Правила: {rules}' },
    rules: { text: 'Не спамить' },
  });
  await captcha.sendWelcome({
    api: mockApi,
    chat: { id: -8200, type: 'supergroup', title: 'ChatTitle' },
    chatId: -8200,
    user: { id: 9001, is_bot: false, first_name: '{chat}' },
    settings: welcomeSettings,
    replyTo: null,
  });
  const welcomeText = sent[0]?.text || '';
  check('welcome: placeholder inside user name not replaced twice', welcomeText.includes('>{chat}</a>') && welcomeText.includes('Чат: ChatTitle'), welcomeText);
  check('welcome: rules placeholder replaced', welcomeText.includes('Правила: Не спамить'), welcomeText);

  // --- captcha: existing captcha checked before restrict ---
  let restrictCalls = 0;
  globalThis.__asbApi = {
    getChatMember: async () => ({ status: 'member', custom_title: '' }),
    getChat: async () => ({ permissions: { can_send_messages: true } }),
    restrictChatMember: async () => {
      restrictCalls++;
      return true;
    },
  };
  globalThis.__asbApiToken = '123:test';
  await store.setJSON('captchas:-8201', {
    9002: { exp: Date.now() + 60000, mode: 'button', opts: ['✅'], ans: 0, messageId: 0, name: 'U', createdAt: Date.now() },
  });
  const existingRes = await captcha.createCaptcha({
    api: { restrictChatMember: async () => { restrictCalls++; return true; } },
    chatId: -8201,
    chatTitle: 'C',
    user: { id: 9002, is_bot: false, first_name: 'U' },
    settings: sanitizeSettings({ captcha: { enabled: true } }),
    replyTo: null,
  });
  check('captcha: existing captcha returned before restrict', existingRes.ok === true && existingRes.existing === true && restrictCalls === 0, JSON.stringify({ existingRes, restrictCalls }));
  await store.kvDel('captchas:-8201');

  // --- captcha: failed restore returns captcha and error, retry succeeds ---
  await store.setJSON('captchas:-8202', {
    9003: { exp: Date.now() + 60000, mode: 'button', opts: ['✅'], ans: 0, messageId: 0, name: 'U', createdAt: Date.now() },
  });
  let shouldFailRestore = true;
  const restoreCalls = [];
  const cbApi = {
    getChat: async () => ({ permissions: { can_send_messages: true } }),
    restrictChatMember: async () => {
      restoreCalls.push(1);
      if (shouldFailRestore) throw new Error('CHAT_ADMIN_REQUIRED');
      return true;
    },
    deleteMessage: async () => true,
  };
  const cbFail = await captcha.handleCaptchaCallback({
    api: cbApi,
    chatId: -8202,
    chatTitle: 'C',
    user: { id: 9003, is_bot: false, first_name: 'U' },
    data: 'cap:9003:0',
  });
  check('captcha callback: restore failure reported', cbFail.alert === true && /Не удалось снять ограничения/.test(cbFail.answer), JSON.stringify(cbFail));
  const mapAfterFail = await store.getJSON('captchas:-8202', {});
  check('captcha callback: captcha kept after restore failure', Boolean(mapAfterFail['9003']), JSON.stringify(mapAfterFail));
  shouldFailRestore = false;
  const cbOk = await captcha.handleCaptchaCallback({
    api: cbApi,
    chatId: -8202,
    chatTitle: 'C',
    user: { id: 9003, is_bot: false, first_name: 'U' },
    data: 'cap:9003:0',
  });
  check('captcha callback: retry passes', cbOk.passed === true && cbOk.alert === false, JSON.stringify(cbOk));
  const mapAfterOk = await store.getJSON('captchas:-8202', {});
  check('captcha callback: captcha removed after success', !mapAfterOk['9003'], JSON.stringify(mapAfterOk));
  await store.kvDel('captchas:-8202');

  // --- sandbox: startTrust refreshes TTL; media fields blocked ---
  await store.setJSON('trust:-8203:9004', { count: 0, trusted: false, bioChecked: false, createdAt: 1, updatedAt: 1 }, 10);
  await sandbox.startTrust(-8203, 9004);
  const refreshedTtl = globalThis.__asbMemory.kv.get('trust:-8203:9004').exp - Date.now();
  check('sandbox: startTrust refreshes TTL', refreshedTtl > 6 * 24 * 3600 * 1000, `ttl=${refreshedTtl}`);
  const sbSettings = sanitizeSettings({});
  for (const field of ['photo', 'document', 'video', 'animation', 'sticker', 'audio']) {
    const msg = { caption: 'x', [field]: [{ file_id: 'f' }] };
    check(`sandbox: ${field} blocked`, sandbox.analyzeSandboxMessage(msg, sbSettings).hit === true);
  }

  // --- atomic read-modify-write helpers ---
  const statChat = -8300;
  await Promise.all(Array.from({ length: 20 }, () => chatdata.bumpStats(statChat, { messages: 1 })));
  check('atomic bumpStats: no lost updates', (await chatdata.getStats(statChat)).messages === 20, JSON.stringify(await chatdata.getStats(statChat)));
  await Promise.all(Array.from({ length: 12 }, (_, i) => chatdata.addLog(statChat, { type: 'delete', reason: `r${i}` })));
  check('atomic addLog: no lost logs', (await chatdata.getLogs(statChat)).length === 12, `len=${(await chatdata.getLogs(statChat)).length}`);
  const settingsChat = -8301;
  await chatdata.saveSettings(settingsChat, {});
  await Promise.all([
    chatdata.saveSettings(settingsChat, { links: { action: 'mute' } }),
    chatdata.saveSettings(settingsChat, { stopWords: { enabled: false } }),
    chatdata.saveSettings(settingsChat, { flood: { count: 9 } }),
  ]);
  const merged = await chatdata.getSettings(settingsChat);
  check('atomic saveSettings: concurrent patches preserved', merged.links.action === 'mute' && merged.stopWords.enabled === false && merged.flood.count === 9, JSON.stringify({ links: merged.links.action, stopWords: merged.stopWords.enabled, flood: merged.flood.count }));

  // --- ads: once-ad failure retries, busy manual send rejected ---
  const onceAd = await ads.createAd(-8400, {
    ...ads.normalizeAdInput({ name: 'OnceFail', text: 'Test', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
  });
  const failingApi = {
    sendMessage: async () => { throw { description: 'Bad Request: chat not found' }; },
    sendPhoto: async () => { throw { description: 'Bad Request: chat not found' }; },
    deleteMessage: async () => true,
    pinChatMessage: async () => true,
  };
  const failRes = await ads.processDueAds(failingApi);
  let list = await ads.getAds(-8400);
  check('ads: once failure keeps enabled and schedules retry', failRes.failed === 1 && list[0].enabled === true && list[0].nextRunAt > Date.now(), JSON.stringify({ failRes, ad: list[0] }));
  const okApi = {
    sendMessage: async () => ({ message_id: 777 }),
    sendPhoto: async () => ({ message_id: 778 }),
    deleteMessage: async () => true,
    pinChatMessage: async () => true,
  };
  const retryRes = await ads.processDueAds(okApi, { now: list[0].nextRunAt + 1 });
  list = await ads.getAds(-8400);
  check('ads: once retry succeeds and disables ad', retryRes.sent === 1 && list[0].enabled === false && list[0].nextRunAt === 0 && list[0].sentCount === 1, JSON.stringify({ retryRes, ad: list[0] }));

  await store.kvSet('ads:lock', 'busy', 30);
  const busy = await ads.sendAdNow(okApi, -8400, onceAd.id);
  await store.kvDel('ads:lock');
  check('ads: manual send respects cron lock', busy.ok === false && busy.busy === true && /несколько секунд/i.test(busy.error || ''), JSON.stringify(busy));

  // --- token-safe locks ---
  await store.kvSet('test:lockkey', 'tokenA', 30);
  check('lock: wrong token does not delete', (await store.kvCompareAndDel('test:lockkey', 'tokenB')) === 0 && (await store.kvGet('test:lockkey')) === 'tokenA');
  check('lock: right token deletes', (await store.kvCompareAndDel('test:lockkey', 'tokenA')) === 1 && (await store.kvGet('test:lockkey')) === null);
  await store.kvSet('test:lockkey', 'tokenA', 30);
  check('lock: wrong token does not extend', (await store.kvCompareAndExpire('test:lockkey', 'tokenB', 100)) === 0);
  check('lock: right token extends', (await store.kvCompareAndExpire('test:lockkey', 'tokenA', 100)) === 1);
  await store.kvDel('test:lockkey');

  // withLock timeout throws and does not execute fn
  await store.kvSet('test:held', 'token', 10);
  let heldFnCalled = false;
  let lockErr = null;
  try {
    await store.withLock('test:held', async () => { heldFnCalled = true; }, { waitMs: 50 });
  } catch (error) {
    lockErr = error;
  }
  check('lock: timeout throws LOCK_TIMEOUT and skips fn', lockErr?.code === 'LOCK_TIMEOUT' && heldFnCalled === false, String(lockErr));
  await store.kvDel('test:held');

  // Redis EVAL path and fallback
  const origFetch = globalThis.fetch;
  const origUrl = process.env.UPSTASH_REDIS_REST_URL;
  const origToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
    let redisCmds = [];
    globalThis.fetch = async (url, init) => {
      const cmds = JSON.parse(init.body);
      redisCmds.push(cmds[0]);
      return { ok: true, status: 200, json: async () => cmds.map(() => ({ result: 1 })) };
    };
    const evalRes = await store.kvCompareAndDel('k', 'v');
    check('redis: compare-and-del uses EVAL', evalRes === 1 && redisCmds[0]?.[0] === 'EVAL', JSON.stringify(redisCmds));
    redisCmds = [];
    globalThis.fetch = async (url, init) => {
      const cmds = JSON.parse(init.body);
      const cmd = cmds[0][0];
      redisCmds.push(cmds[0]);
      if (cmd === 'EVAL') return { ok: true, status: 200, json: async () => [{ error: 'ERR unknown command' }] };
      if (cmd === 'GET') return { ok: true, status: 200, json: async () => [{ result: 'v' }] };
      return { ok: true, status: 200, json: async () => [{ result: 1 }] };
    };
    let luaErr = null;
    try {
      await store.kvCompareAndDel('k', 'v');
    } catch (error) {
      luaErr = error;
    }
    check('redis: CAS forbidden when EVAL unsupported', luaErr?.code === 'REDIS_LUA_UNSUPPORTED', String(luaErr));
    redisCmds = [];
    process.env.ALLOW_REDIS_CAS_FALLBACK = '1';
    const fallbackRes = await store.kvCompareAndDel('k', 'v');
    delete process.env.ALLOW_REDIS_CAS_FALLBACK;
    check('redis: explicit fallback when ALLOW_REDIS_CAS_FALLBACK=1', fallbackRes === 1 && redisCmds.some((c) => c[0] === 'GET') && redisCmds.some((c) => c[0] === 'DEL'), JSON.stringify(redisCmds));
  } finally {
    globalThis.fetch = origFetch;
    if (origUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL = origUrl;
    if (origToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN = origToken;
  }

  // --- expired captcha: failAction none keeps record on restore failure ---
  const expChat = -8500;
  await store.setJSON(`captchas:${expChat}`, { 9005: { exp: Date.now() - 1000, messageId: 55, name: 'U' } });
  let restoreOk = false;
  const expApi = {
    getChat: async () => ({ permissions: { can_send_messages: true } }),
    restrictChatMember: async () => { if (!restoreOk) throw new Error('CHAT_ADMIN_REQUIRED'); return true; },
    banChatMember: async () => { throw new Error('CHAT_ADMIN_REQUIRED'); },
    unbanChatMember: async () => true,
    deleteMessage: async () => true,
  };
  const expSettings = sanitizeSettings({ captcha: { failAction: 'none' } });
  const processed1 = await captcha.processExpiredCaptchas({ api: expApi, chatId: expChat, chatTitle: 'C', settings: expSettings });
  check('captcha expiry: failed restore keeps record', processed1 === 0 && Boolean((await store.getJSON(`captchas:${expChat}`, {}))['9005']), JSON.stringify(await store.getJSON(`captchas:${expChat}`, {})));
  const expMapAfterFail = await store.getJSON(`captchas:${expChat}`, {});
  check('captcha expiry: failed restore sets backoff', Boolean(expMapAfterFail['9005']?.retryAfter && expMapAfterFail['9005']?.attempts === 1), JSON.stringify(expMapAfterFail));
  if (expMapAfterFail['9005']) expMapAfterFail['9005'].retryAfter = 0;
  await store.setJSON(`captchas:${expChat}`, expMapAfterFail);
  restoreOk = true;
  const processed2 = await captcha.processExpiredCaptchas({ api: expApi, chatId: expChat, chatTitle: 'C', settings: expSettings });
  check('captcha expiry: retry succeeds and removes record', processed2 === 1 && !(await store.getJSON(`captchas:${expChat}`, {}))['9005']);

  await store.setJSON(`captchas:${expChat}`, { 9006: { exp: Date.now() + 60000, mode: 'button', opts: ['ok'], ans: 0, messageId: 56, name: 'U', createdAt: Date.now() } });
  await chatdata.saveSettings(expChat, { enabled: false, captcha: { enabled: false } });
  const disCb = await captcha.handleCaptchaCallback({ api: expApi, chatId: expChat, chatTitle: 'C', user: { id: 9006, is_bot: false, first_name: 'U' }, data: 'cap:9006:0' });
  check('captcha callback: disabled captcha does not punish', disCb.alert === false && !(await store.getJSON(`captchas:${expChat}`, {}))['9006'], JSON.stringify(disCb));

  // disabled callback restore failure keeps captcha
  restoreOk = false;
  await store.setJSON(`captchas:${expChat}`, { 9007: { exp: Date.now() + 60000, mode: 'button', opts: ['ok'], ans: 0, messageId: 57, name: 'U', createdAt: Date.now() } });
  const disFail = await captcha.handleCaptchaCallback({ api: expApi, chatId: expChat, chatTitle: 'C', user: { id: 9007, is_bot: false, first_name: 'U' }, data: 'cap:9007:0' });
  check('captcha callback: disabled restore failure keeps record', disFail.alert === true && Boolean((await store.getJSON(`captchas:${expChat}`, {}))['9007']), JSON.stringify(disFail));
  await store.kvDel(`captchas:${expChat}`);

  // expiry kick/ban failure keeps record
  await store.setJSON(`captchas:${expChat}`, { 9008: { exp: Date.now() - 1000, messageId: 58, name: 'U' } });
  const kickProcessed = await captcha.processExpiredCaptchas({ api: expApi, chatId: expChat, chatTitle: 'C', settings: sanitizeSettings({ captcha: { failAction: 'kick' } }) });
  check('captcha expiry: failed punishment keeps record', kickProcessed === 0 && Boolean((await store.getJSON(`captchas:${expChat}`, {}))['9008']), JSON.stringify(await store.getJSON(`captchas:${expChat}`, {})));
  for (let i = 0; i < 4; i++) {
    const m = await store.getJSON(`captchas:${expChat}`, {});
    if (m['9008']) m['9008'].retryAfter = 0;
    await store.setJSON(`captchas:${expChat}`, m);
    await captcha.processExpiredCaptchas({ api: expApi, chatId: expChat, chatTitle: 'C', settings: sanitizeSettings({ captcha: { failAction: 'kick' } }) });
  }
  check('captcha expiry: gives up after max attempts', !(await store.getJSON(`captchas:${expChat}`, {}))['9008']);
  await store.kvDel(`captchas:${expChat}`);

  // После исчерпания попыток наказания пробуем снять ограничения и пишем причину в лог.
  {
    const giveUpChat = -8501;
    await store.kvDel(`captchas:${giveUpChat}`);
    await store.kvDel(`chat:logs:${giveUpChat}`);
    await store.setJSON(`captchas:${giveUpChat}`, { 9009: { exp: Date.now() - 1000, messageId: 59, name: 'U' } });
    let restoreCalls2 = 0;
    const giveUpMessages = [];
    const giveUpApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => { restoreCalls2++; return true; },
      banChatMember: async () => { throw new Error('CHAT_ADMIN_REQUIRED'); },
      unbanChatMember: async () => true,
      deleteMessage: async () => true,
      sendMessage: async (chatId, text, options) => { giveUpMessages.push({ chatId, text, options }); return { message_id: 1 }; },
    };
    const giveUpSettings = sanitizeSettings({ captcha: { failAction: 'kick' } });
    for (let i = 0; i < 5; i++) {
      const m = await store.getJSON(`captchas:${giveUpChat}`, {});
      if (m['9009']) m['9009'].retryAfter = 0;
      await store.setJSON(`captchas:${giveUpChat}`, m);
      await captcha.processExpiredCaptchas({ api: giveUpApi, chatId: giveUpChat, chatTitle: 'C', settings: giveUpSettings });
    }
    const giveUpLogs = await chatdata.getLogs(giveUpChat);
    const failLog = giveUpLogs.find((l) => l.type === 'captcha_fail');
    check('captcha expiry: give-up attempts restorePermissions fallback', restoreCalls2 >= 1, `calls=${restoreCalls2}`);
    check('captcha expiry: give-up log records fallback and error', Boolean(failLog) && /ограничения сняты повторной попыткой/i.test(failLog.reason || '') && /CHAT_ADMIN_REQUIRED/.test(failLog.error || ''), JSON.stringify(failLog));
    check('captcha expiry: notifies chat directly without log channel', giveUpMessages.length === 1 && giveUpMessages[0].chatId === giveUpChat && /Капча не пройдена/.test(giveUpMessages[0].text) && /CHAT_ADMIN_REQUIRED/.test(giveUpMessages[0].text) && giveUpMessages[0].options?.parse_mode === 'HTML', JSON.stringify(giveUpMessages));
    await store.kvDel(`captchas:${giveUpChat}`);
  }

  // --- session revocation ---
  const { makeSession, serializeSessionCookie, getSession, revokeSession } = await import(lib('auth.js'));
  process.env.ADMIN_IDS = '123456';
  const session = makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 });
  const cookie = serializeSessionCookie(session).split(';')[0];
  const mkReq = () => new Request('https://example.test/api', { headers: { cookie } });
  const s1 = await getSession(mkReq());
  check('session: valid before revoke', s1 && s1.uid === 123456 && s1.sid === session.sid, JSON.stringify(s1));
  await revokeSession(session);
  const s2 = await getSession(mkReq());
  check('session: revoked after logout', s2 === null);
  const legacyCookie = serializeSessionCookie({ uid: 123456, name: 'Admin', via: 'telegram', av: 1, exp: Date.now() + 60000 }).split(';')[0];
  const legacyReq = new Request('https://example.test/api', { headers: { cookie: legacyCookie } });
  check('session: legacy cookie without sid rejected', (await getSession(legacyReq)) === null);

  // Отзыв из другого инстанса: локальный негативный кэш живёт не дольше 1 секунды.
  const otherSession = makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 });
  const otherCookie = serializeSessionCookie(otherSession).split(';')[0];
  const otherReq = () => new Request('https://example.test/api', { headers: { cookie: otherCookie } });
  check('session: active cached', (await getSession(otherReq()))?.sid === otherSession.sid);
  await store.kvSet(`session:revoked:${otherSession.sid}`, '1', 60);
  check('session: cached active briefly after other-instance revoke', (await getSession(otherReq())) !== null);
  check('session: fresh check sees other-instance revoke immediately', (await getSession(otherReq(), { fresh: true })) === null);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  check('session: revoked after negative cache TTL', (await getSession(otherReq())) === null);
  delete process.env.ADMIN_IDS;

  // --- production setup code requirement ---
  const { validateSetupInput } = await import(lib('setup/validation.js'));
  const prevNodeEnv = process.env.NODE_ENV;
  const prevFirst = process.env.FIRST_RUN_PASSWORD;
  delete process.env.FIRST_RUN_PASSWORD;
  delete process.env.FIRST_RUN_PIN;
  delete process.env.SETUP_SECRET;
  delete process.env.CRON_SECRET;
  process.env.NODE_ENV = 'production';
  const setupRes = await validateSetupInput({ setupCode: '2468', password: 'password123', adminIds: '' });
  check('setup: default 2468 disabled in production', setupRes.ok === false && setupRes.status === 403, JSON.stringify(setupRes));
  process.env.NODE_ENV = prevNodeEnv;
  if (prevFirst !== undefined) process.env.FIRST_RUN_PASSWORD = prevFirst;

  // --- member cache unknown exempt ---
  globalThis.__asbApi = { getChatMember: async () => { throw new Error('network down'); } };
  globalThis.__asbApiToken = '123:test';
  await store.kvDel('member:-8600:777');
  const exemptUnknown = await telegram.isExempt(sanitizeSettings({ exemptAdmins: true }), -8600, 777);
  check('member cache: unknown status exempts from moderation when exemptAdmins', exemptUnknown === true);
  await store.setJSON('member:-8601:1', { status: 'administrator', customTitle: '', freshUntil: Date.now() - 1 });
  globalThis.__asbApi = { getChatMember: async () => { throw new Error('network down'); } };
  globalThis.__asbApiToken = '123:test';
  const preserved = await telegram.getMemberCached(-8601, 1);
  check('member cache: known admin preserved on API error', preserved.status === 'administrator');

  // --- captcha expiry: per-user isolation ---
  {
    const isoChat = -8502;
    await store.kvDel(`captchas:${isoChat}`);
    await store.kvDel(`chat:logs:${isoChat}`);
    await store.setJSON(`captchas:${isoChat}`, {
      9010: { exp: Date.now() - 1000, name: 'A' },
      9011: { exp: Date.now() - 1000, name: 'B' },
    });
    const isoApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => true,
      banChatMember: async (chatId, userId) => {
        if (userId === 9010) throw new Error('sync ban failure');
        return true;
      },
      unbanChatMember: async () => true,
      deleteMessage: async () => true,
      sendMessage: async () => ({ message_id: 1 }),
    };
    const isoProcessed = await captcha.processExpiredCaptchas({
      api: isoApi,
      chatId: isoChat,
      chatTitle: 'C',
      settings: sanitizeSettings({ captcha: { failAction: 'kick' } }),
    });
    const isoMap = await store.getJSON(`captchas:${isoChat}`, {});
    check('captcha expiry: failure for one user does not block others', isoProcessed === 1 && Boolean(isoMap['9010']) && !isoMap['9011'], JSON.stringify({ isoProcessed, isoMap }));
    await store.kvDel(`captchas:${isoChat}`);
  }

  // --- captcha create: failed restore after send failure saved as restoreOnly ---
  {
    const rcChat = -8503;
    await store.kvDel(`captchas:${rcChat}`);
    await store.kvDel(`chat:logs:${rcChat}`);
    await store.kvDel(`member:${rcChat}:9012`);
    globalThis.__asbApi = { getChatMember: async () => ({ status: 'member', custom_title: '' }) };
    globalThis.__asbApiToken = '123:test';
    let restrictCalls = 0;
    const rcApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => {
        restrictCalls++;
        if (restrictCalls === 1) return true;
        throw new Error('restore fail');
      },
      sendMessage: async () => { throw new Error('send fail'); },
      banChatMember: async () => true,
      unbanChatMember: async () => true,
      deleteMessage: async () => true,
    };
    const rcRes = await captcha.createCaptcha({
      api: rcApi,
      chatId: rcChat,
      chatTitle: 'C',
      user: { id: 9012, is_bot: false, first_name: 'U' },
      settings: sanitizeSettings({ captcha: { enabled: true } }),
      replyTo: null,
    });
    const rcMap = await store.getJSON(`captchas:${rcChat}`, {});
    check('captcha create: failed restore saved as restoreOnly retry', rcRes.ok === false && rcMap['9012']?.restoreOnly === true && rcMap['9012']?.messageId === 0 && rcMap['9012']?.exp <= Date.now(), JSON.stringify({ rcRes, rec: rcMap['9012'] }));
    let restoreOk = false;
    const rcApi2 = {
      ...rcApi,
      restrictChatMember: async () => { restoreOk = true; return true; },
    };
    const rcProcessed = await captcha.processExpiredCaptchas({
      api: rcApi2,
      chatId: rcChat,
      chatTitle: 'C',
      settings: sanitizeSettings({ captcha: { failAction: 'kick' } }),
    });
    check('captcha create: restoreOnly retry restores and removes record', restoreOk === true && rcProcessed === 1 && !(await store.getJSON(`captchas:${rcChat}`, {}))['9012'], JSON.stringify({ rcProcessed, restoreOk }));
    await store.kvDel(`captchas:${rcChat}`);
  }

  // --- access: unknown status returns separate reason ---
  const { getChatAccess, canManageChat } = await import(lib('auth.js'));
  await chatdata.saveChatInfo({ id: -8610, title: 'UnknownAccess', type: 'supergroup' }, { active: true });
  await store.kvDel('member:-8610:777');
  globalThis.__asbApi = { getChatMember: async () => { throw new Error('network down'); } };
  globalThis.__asbApiToken = '123:test';
  const accessUnknown = await getChatAccess({ uid: 777, global: false }, '-8610');
  check('access: unknown status returns reason unknown', accessUnknown.ok === false && accessUnknown.reason === 'unknown', JSON.stringify(accessUnknown));
  check('access: canManageChat false for unknown', (await canManageChat({ uid: 777, global: false }, '-8610')) === false);
  const accessGlobal = await getChatAccess({ uid: 1, global: true }, '-8610');
  check('access: global admin allowed', accessGlobal.ok === true);

  console.log(fails ? `\n${fails} FAILED` : '\nALL IMPROVEMENT TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
