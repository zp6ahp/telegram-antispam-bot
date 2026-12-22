import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('high-priority fixes suite', async () => {
  process.env.BOT_TOKEN = '123:test';
  process.env.CAS_API_KEY = 'cas-key-123456';
  process.env.APP_URL = 'https://asb.example.vercel.app';
  process.env.TELEGRAM_WEBHOOK_SECRET = '';

  const ROOT = ROOT_DIR;
  const { sanitizeSettings } = await import(pathToFileURL(ROOT).href + '/lib/settings.js');
  const store = await import(pathToFileURL(ROOT).href + '/lib/store.js');
  const chatdata = await import(pathToFileURL(ROOT).href + '/lib/chatdata.js');
  const sandbox = await import(pathToFileURL(ROOT).href + '/lib/sandbox.js');
  const { handleNewMember } = await import(pathToFileURL(ROOT).href + '/lib/bot/join.js');
  const { handleMessage } = await import(pathToFileURL(ROOT).href + '/lib/bot/messages.js');
  const { warnUser, buildWarnNotice } = await import(pathToFileURL(ROOT).href + '/lib/moderation/warnings.js');
  const spamdb = await import(pathToFileURL(ROOT).href + '/lib/spamdb.js');
  const { ADS_CHATS_KEY, AD_DELETIONS_KEY } = await import(pathToFileURL(ROOT).href + '/lib/ads/keys.js');
  const webhookRoute = await import(pathToFileURL(ROOT).href + '/app/api/webhook/route.js');

  let fails = 0;
  const check = (name, cond, extra = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
    if (!cond) fails++;
  };
  const jsonRes = (obj, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });

  // ============ 1. handleNewMember respects settings.enabled ============
  {
    const chat = { id: -7001, type: 'supergroup', title: 'Disabled Chat' };
    await chatdata.saveChatInfo(chat, { active: true });
    await chatdata.saveSettings(chat.id, {
      enabled: false,
      welcome: { enabled: true, text: 'Hi {name}' },
      captcha: { enabled: true, mode: 'button', timeoutSec: 90, failAction: 'kick' },
      spamDb: { enabled: true, cas: true, lols: true, onJoin: true, inSandbox: true, action: 'ban', cacheMinutes: 10 },
      sandbox: { enabled: true, messagesToTrust: 3, maxMessageLength: 300, blockTelegramLinks: true, blockLinksMentions: true, blockForwards: true, blockMedia: true, checkBio: true, action: 'delete' },
    });
    const calls = [];
    const api = new Proxy({}, { get: (_, method) => async (...args) => { calls.push([method, args]); return { ok: true, result: { message_id: 1 } }; } });
    await handleNewMember({ api, chat, user: { id: 7001, is_bot: false, first_name: 'New' }, replyTo: 10 });
    check('1. disabled chat: handleNewMember makes no Telegram calls', calls.length === 0, JSON.stringify(calls));
    check('1. disabled chat: no trust record created', (await sandbox.getTrust(chat.id, 7001)) === null);
    check('1. disabled chat: no logs written', (await chatdata.getLogs(chat.id)).length === 0);
    // enabled chat still works (welcome sent)
    await chatdata.saveSettings(chat.id, { enabled: true, captcha: { enabled: false }, sandbox: { enabled: false }, spamDb: { enabled: false } });
    await handleNewMember({ api, chat, user: { id: 7002, is_bot: false, first_name: 'New2' }, replyTo: 11 });
    check('1. enabled chat: welcome still sent', calls.some(([m]) => m === 'sendMessage'), JSON.stringify(calls.map(c => c[0])));
  }

  // ============ 2. webhook fails closed without secret ============
  {
    process.env.TELEGRAM_WEBHOOK_SECRET = '';
    let fetchCalls = [];
    globalThis.fetch = async (url) => { fetchCalls.push(String(url)); throw new Error('unexpected fetch ' + url); };
    let res = await webhookRoute.POST(new Request('https://asb.example/api/webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
    check('2. webhook without configured secret -> 503', res.status === 503, `status=${res.status}`);
    check('2. webhook without secret does not process update', fetchCalls.length === 0, JSON.stringify(fetchCalls));

    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
    res = await webhookRoute.POST(new Request('https://asb.example/api/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong' }, body: '{}' }));
    check('2. webhook with wrong secret -> 403', res.status === 403, `status=${res.status}`);

    globalThis.fetch = async (url) => {
      fetchCalls.push(String(url));
      if (String(url).includes('/getMe')) return jsonRes({ ok: true, result: { id: 123, is_bot: true, first_name: 'Bot', username: 'test_bot' } });
      return jsonRes({ ok: true, result: true });
    };
    fetchCalls = [];
    res = await webhookRoute.POST(new Request('https://asb.example/api/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret_12345678' }, body: '{}' }));
    check('2. webhook with correct secret accepted', res.status === 200, `status=${res.status}`);
    process.env.TELEGRAM_WEBHOOK_SECRET = '';
  }

  // ============ 3. sender_chat handled before from.is_bot ============
  {
    const chat = { id: -7002, type: 'supergroup', title: 'Channel Test' };
    await chatdata.saveChatInfo(chat, { active: true });
    await chatdata.saveSettings(chat.id, {
      enabled: true,
      captcha: { enabled: false },
      sandbox: { enabled: false },
      spamDb: { enabled: false },
      forwards: { enabled: false, blockChannelSenders: true },
    });
    const calls = [];
    const api = new Proxy({}, { get: (_, method) => async (...args) => { calls.push([method, args]); return true; } });
    await handleMessage({
      chat,
      api,
      msg: {
        message_id: 801,
        date: 1,
        text: 'buy',
        from: { id: 777000, is_bot: true, first_name: 'Channel_Bot' },
        sender_chat: { id: -100999, type: 'channel', title: 'Ad Channel' },
      },
    });
    check('3. channel sender with from.is_bot=true: message deleted', calls.some(([m, a]) => m === 'deleteMessage' && a[1] === 801), JSON.stringify(calls));
    check('3. channel sender with from.is_bot=true: sender chat banned', calls.some(([m, a]) => m === 'banChatSenderChat' && a[1] === -100999), JSON.stringify(calls));

    calls.length = 0;
    await handleMessage({
      chat,
      api,
      msg: {
        message_id: 802,
        date: 1,
        text: 'buy',
        sender_chat: { id: -100998, type: 'channel', title: 'Ad Channel 2' },
      },
    });
    check('3. channel sender without from: handled', calls.some(([m]) => m === 'banChatSenderChat'), JSON.stringify(calls));

    calls.length = 0;
    await handleMessage({
      chat,
      api,
      msg: {
        message_id: 803,
        date: 1,
        text: 'anon admin',
        from: { id: 777000, is_bot: true, first_name: 'GroupAnonymousBot' },
        sender_chat: { id: chat.id, type: 'supergroup', title: chat.title },
      },
    });
    check('3. anonymous admin message ignored', calls.length === 0, JSON.stringify(calls));

    calls.length = 0;
    await handleMessage({
      chat,
      api,
      msg: {
        message_id: 804,
        date: 1,
        text: 'auto forward',
        is_automatic_forward: true,
        from: { id: 777000, is_bot: true, first_name: 'Channel_Bot' },
        sender_chat: { id: -100997, type: 'channel', title: 'Auto' },
      },
    });
    check('3. automatic forward still ignored', calls.length === 0, JSON.stringify(calls));
  }

  // ============ 4. trust TTL dynamic ============
  {
    const chatId = -7003;
    const userId = 7003;
    await sandbox.saveTrust(chatId, userId, { count: 0, trusted: false, bioChecked: false });
    const key = `trust:${chatId}:${userId}`;
    const mem = globalThis.__asbMemory.kv.get(key);
    const untrustedTtl = mem.exp - Date.now();
    check('4. untrusted trust TTL is 7 days', Math.abs(untrustedTtl - sandbox.UNTRUSTED_TRUST_TTL_SEC * 1000) < 5000, `ttl=${untrustedTtl}`);
    check('4. untrusted TTL is not 90 days', untrustedTtl < 8 * 24 * 3600 * 1000);

    await sandbox.saveTrust(chatId, userId, { count: 3, trusted: true, bioChecked: true });
    const mem2 = globalThis.__asbMemory.kv.get(key);
    const trustedTtl = mem2.exp - Date.now();
    check('4. trusted trust TTL is 30 days', Math.abs(trustedTtl - sandbox.TRUSTED_TRUST_TTL_SEC * 1000) < 5000, `ttl=${trustedTtl}`);
  }

  // ============ 5. removeChat / migrateChatData full cleanup ============
  {
    const otherChat = -7009;
    await store.setAdd('chats', String(otherChat));
    await store.setJSON(`trust:${otherChat}:555`, { count: 2, trusted: false });
    await store.setJSON(`ads:${otherChat}`, [{ id: 'other-ad', chatId: otherChat }]);
    await store.setAdd(ADS_CHATS_KEY, String(otherChat));

    // --- removeChat ---
    const removeId = -7010;
    await chatdata.saveChatInfo({ id: removeId, title: 'Remove Me', type: 'supergroup' }, { active: true });
    await chatdata.saveSettings(removeId, { rules: { text: 'remove rules' } });
    await chatdata.bumpStats(removeId, { messages: 3 });
    await chatdata.addLog(removeId, { type: 'delete', reason: 'x' });
    await store.setJSON(`ads:${removeId}`, [{ id: 'rm-ad', chatId: removeId }]);
    await store.setAdd(ADS_CHATS_KEY, String(removeId));
    await store.setJSON(`captchas:${removeId}`, { '555': { exp: Date.now() + 1000 } });
    await chatdata.saveWarns(removeId, 555, [{ reason: 'w', at: Date.now(), by: 'bot' }], 14);
    await store.setJSON(`trust:${removeId}:555`, { count: 0, trusted: false });
    await store.setJSON(`flood:${removeId}:555`, [Date.now()]);
    await store.setJSON(`dup:${removeId}:555`, [{ h: 'h', t: Date.now() }]);
    await store.setJSON(`member:${removeId}:555`, { status: 'member', freshUntil: Date.now() + 1000 });
    await store.setJSON(`reportcd:${removeId}:555`, 1, 30);
    await store.setJSON(`join:${removeId}:555`, '1', 30);
    await store.setJSON(AD_DELETIONS_KEY, [
      { chatId: removeId, messageId: 1, deleteAt: 1 },
      { chatId: otherChat, messageId: 2, deleteAt: 2 },
    ]);

    globalThis.__asbApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => true,
    };
    globalThis.__asbApiToken = '123:test';
    await chatdata.removeChat(removeId);

    const removeKeys = [
      `chat:info:${removeId}`, `chat:settings:${removeId}`, `chat:stats:${removeId}`, `chat:logs:${removeId}`,
      `ads:${removeId}`, `captchas:${removeId}`, `warns:${removeId}:555`, `trust:${removeId}:555`,
      `flood:${removeId}:555`, `dup:${removeId}:555`, `member:${removeId}:555`, `reportcd:${removeId}:555`, `join:${removeId}:555`,
    ];
    const left = [];
    for (const k of removeKeys) if ((await store.kvGet(k)) !== null) left.push(k);
    check('5. removeChat deletes all chat-scoped keys', left.length === 0, JSON.stringify(left));
    check('5. removeChat removes chat from chats set', !(await store.setMembers('chats')).includes(String(removeId)));
    check('5. removeChat removes chat from ads:chats', !(await store.setMembers(ADS_CHATS_KEY)).includes(String(removeId)));
    const delAfterRemove = await store.getJSON(AD_DELETIONS_KEY, []);
    check('5. removeChat cleans ad deletions for chat, keeps others', delAfterRemove.length === 1 && delAfterRemove[0].chatId === otherChat, JSON.stringify(delAfterRemove));
    check('5. removeChat keeps other chat keys', (await store.getJSON(`trust:${otherChat}:555`, null))?.count === 2);

    // --- migrateChatData ---
    const oldId = -7020;
    const newId = -7021;
    await chatdata.saveChatInfo({ id: oldId, title: 'Old Group', type: 'group' }, { active: true });
    await chatdata.saveSettings(oldId, { rules: { text: 'old rules' }, enabled: false });
    await chatdata.bumpStats(oldId, { messages: 7 });
    await chatdata.addLog(oldId, { type: 'warn', reason: 'migrate log' });
    await store.setJSON(`ads:${oldId}`, [{ id: 'mig-ad', chatId: oldId, name: 'Migrate Ad' }]);
    await store.setAdd(ADS_CHATS_KEY, String(oldId));
    await store.setJSON(`captchas:${oldId}`, { '555': { exp: Date.now() + 1000, messageId: 5 } });
    await chatdata.saveWarns(oldId, 555, [{ reason: 'w', at: Date.now(), by: 'bot' }], 14);
    await store.setJSON(`trust:${oldId}:555`, { count: 1, trusted: false }, 1234);
    const trustExpBefore = globalThis.__asbMemory.kv.get(`trust:${oldId}:555`).exp;
    await store.setJSON(`flood:${oldId}:555`, [Date.now()]);
    await store.setJSON(`dup:${oldId}:555`, [{ h: 'h', t: Date.now() }]);
    await store.setJSON(`member:${oldId}:555`, { status: 'member', freshUntil: Date.now() + 1000 });
    await store.setJSON(`reportcd:${oldId}:555`, 1, 30);
    await store.setJSON(`join:${oldId}:555`, '1', 30);
    await store.setJSON(AD_DELETIONS_KEY, [
      { chatId: oldId, messageId: 1, deleteAt: 1 },
      { chatId: otherChat, messageId: 2, deleteAt: 2 },
    ]);

    await chatdata.migrateChatData(oldId, newId, { title: 'New Supergroup', type: 'supergroup' });

    const newInfo = await chatdata.getChatInfo(newId);
    check('5. migrate: new chat info saved', newInfo && newInfo.id === newId && newInfo.title === 'New Supergroup');
    check('5. migrate: old chat info removed', (await chatdata.getChatInfo(oldId)) === null);
    check('5. migrate: settings transferred', (await chatdata.getSettings(newId)).rules.text === 'old rules' && (await chatdata.getSettings(newId)).enabled === false);
    check('5. migrate: stats transferred', (await chatdata.getStats(newId)).messages === 7);
    check('5. migrate: logs transferred', (await chatdata.getLogs(newId)).some((l) => l.reason === 'migrate log'));
    const movedCaptchas = await store.getJSON(`captchas:${newId}`, null);
    check('5. migrate: captchas transferred', movedCaptchas && movedCaptchas['555']?.messageId === 5);
    const movedAds = await store.getJSON(`ads:${newId}`, null);
    check('5. migrate: ads transferred with new chatId', Array.isArray(movedAds) && movedAds.length === 1 && movedAds[0].id === 'mig-ad' && movedAds[0].chatId === newId, JSON.stringify(movedAds));
    check('5. migrate: old ads removed', (await store.kvGet(`ads:${oldId}`)) === null);
    const adsChats = await store.setMembers(ADS_CHATS_KEY);
    check('5. migrate: ads:chats updated', adsChats.includes(String(newId)) && !adsChats.includes(String(oldId)), JSON.stringify(adsChats));
    const movedTrust = await sandbox.getTrust(newId, 555);
    check('5. migrate: per-user trust moved', movedTrust && movedTrust.count === 1);
    check('5. migrate: per-user key TTL preserved', globalThis.__asbMemory.kv.get(`trust:${newId}:555`).exp === trustExpBefore);
    check('5. migrate: per-user warns moved', (await chatdata.getWarns(newId, 555, 14)).length === 1);
    check('5. migrate: per-user flood/dup/member/reportcd/join moved',
      (await store.kvGet(`flood:${newId}:555`)) !== null &&
      (await store.kvGet(`dup:${newId}:555`)) !== null &&
      (await store.kvGet(`member:${newId}:555`)) !== null &&
      (await store.kvGet(`reportcd:${newId}:555`)) !== null &&
      (await store.kvGet(`join:${newId}:555`)) !== null);
    const oldLeft = [];
    for (const k of [`warns:${oldId}:555`, `trust:${oldId}:555`, `flood:${oldId}:555`, `dup:${oldId}:555`, `member:${oldId}:555`, `reportcd:${oldId}:555`, `join:${oldId}:555`, `captchas:${oldId}`, `chat:settings:${oldId}`, `chat:stats:${oldId}`, `chat:logs:${oldId}`]) {
      if ((await store.kvGet(k)) !== null) oldLeft.push(k);
    }
    check('5. migrate: old per-chat keys removed', oldLeft.length === 0, JSON.stringify(oldLeft));
    const delAfterMigrate = await store.getJSON(AD_DELETIONS_KEY, []);
    check('5. migrate: ad deletions remapped', delAfterMigrate.some((e) => e.chatId === newId && e.messageId === 1) && delAfterMigrate.some((e) => e.chatId === otherChat && e.messageId === 2) && !delAfterMigrate.some((e) => e.chatId === oldId), JSON.stringify(delAfterMigrate));
    const chatsAfter = await store.setMembers('chats');
    check('5. migrate: chats set updated', chatsAfter.includes(String(newId)) && !chatsAfter.includes(String(oldId)), JSON.stringify(chatsAfter));
  }

  // ============ 6. warnUser keeps warnings when punishment fails ============
  {
    const chatId = -7030;
    const userId = 7030;
    const settings = sanitizeSettings({ warnings: { max: 2, action: 'mute', muteMinutes: 5, expireDays: 14 } });
    let shouldFail = true;
    let calls = 0;
    const api = {
      restrictChatMember: async () => { calls++; if (shouldFail) throw new Error('CHAT_ADMIN_REQUIRED'); return true; },
      getChat: async () => ({ permissions: { can_send_messages: true } }),
    };
    const user = { id: userId, first_name: 'Warned' };
    const w1 = await warnUser({ api, chatId, settings, user, reason: 'first' });
    check('6. first warning below limit', w1.count === 1 && w1.punished === false && (await chatdata.getWarns(chatId, userId, 14)).length === 1);
    const w2 = await warnUser({ api, chatId, settings, user, reason: 'second' });
    check('6. limit reached, punishment failed -> error returned', w2.punished === true && Boolean(w2.error) && w2.count === 2, JSON.stringify(w2));
    const kept = await chatdata.getWarns(chatId, userId, 14);
    check('6. warnings preserved after failed punishment', kept.length === 2, JSON.stringify(kept));
    const statsFail = await chatdata.getStats(chatId);
    check('6. failed punishment not counted as punishment', statsFail.punishments === 0 && statsFail.warns === 2, JSON.stringify(statsFail));
    check('6. failure notice mentions not applied', /не применено/.test(buildWarnNotice(user, 'second', w2)));
    shouldFail = false;
    const w3 = await warnUser({ api, chatId, settings, user, reason: 'third' });
    check('6. retry punishment succeeds', w3.punished === true && !w3.error && w3.count === 2, JSON.stringify(w3));
    const cleared = await chatdata.getWarns(chatId, userId, 14);
    check('6. warnings cleared only after success', cleared.length === 0, JSON.stringify(cleared));
    const statsOk = await chatdata.getStats(chatId);
    check('6. successful punishment counted', statsOk.punishments === 1 && statsOk.warns === 3, JSON.stringify(statsOk));
  }

  // ============ 7. spamdb cache key includes active providers ============
  {
    process.env.CAS_API_KEY = 'cas-key-123456';
    let fetchCalls = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      fetchCalls.push(u);
      if (u.includes('api.lols.bot')) return jsonRes({ ok: true, banned: false });
      if (u.includes('api.cas.chat')) return jsonRes({ ok: true, result: { offender: false } });
      throw new Error('unexpected ' + u);
    };
    const sBoth = sanitizeSettings({ spamDb: { enabled: true, cas: true, lols: true, cacheMinutes: 10 } });
    const sLols = sanitizeSettings({ spamDb: { ...sBoth.spamDb, cas: false } });
    const sCas = sanitizeSettings({ spamDb: { ...sBoth.spamDb, lols: false } });

    let r = await spamdb.checkSpamDb(8001, sBoth);
    check('7. both providers: 2 API calls', r.hit === false && fetchCalls.length === 2, JSON.stringify({ r, n: fetchCalls.length }));
    r = await spamdb.checkSpamDb(8001, sBoth);
    check('7. both providers: cache reused', r.cached === true && fetchCalls.length === 2);
    fetchCalls = [];
    r = await spamdb.checkSpamDb(8001, sLols);
    check('7. switching to LOLS-only bypasses old both-providers cache', r.cached !== true && fetchCalls.length === 1 && fetchCalls[0].includes('api.lols.bot'), JSON.stringify({ r, fetchCalls }));
    r = await spamdb.checkSpamDb(8001, sLols);
    check('7. LOLS-only result cached under its own key', r.cached === true && fetchCalls.length === 1);
    fetchCalls = [];
    r = await spamdb.checkSpamDb(8001, sCas);
    check('7. switching to CAS-only makes only CAS call', r.cached !== true && fetchCalls.length === 1 && fetchCalls[0].includes('api.cas.chat'), JSON.stringify({ r, fetchCalls }));

    // CAS key added later: providers change from lols to lols+cas -> cache must miss
    process.env.CAS_API_KEY = '';
    fetchCalls = [];
    r = await spamdb.checkSpamDb(8002, sBoth);
    check('7. no CAS key: only LOLS called', fetchCalls.length === 1 && fetchCalls[0].includes('api.lols.bot'), JSON.stringify(fetchCalls));
    process.env.CAS_API_KEY = 'cas-key-123456';
    fetchCalls = [];
    r = await spamdb.checkSpamDb(8002, sBoth);
    check('7. CAS key added: cache miss and both providers called', r.cached !== true && fetchCalls.length === 2, JSON.stringify({ r, fetchCalls }));

    // only CAS enabled but no key -> skipped (no calls)
    process.env.CAS_API_KEY = '';
    fetchCalls = [];
    r = await spamdb.checkSpamDb(8003, sCas);
    check('7. CAS-only without key skipped', r.skipped === true && fetchCalls.length === 0, JSON.stringify(r));
    process.env.CAS_API_KEY = 'cas-key-123456';
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL HIGH-PRIORITY TESTS PASSED');
    assert.equal(fails, 0, `${fails} checks failed`);});
