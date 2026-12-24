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
const { buildSystemPatch } = await import(lib('system-service/patch.js'));
const { registerCaptchaCallback } = await import(lib('bot/events/captcha-callback.js'));
const { blockIfPendingCaptcha } = await import(lib('bot/messages/captcha-gate.js'));
const { resolveChat } = await import(lib('api/chat-access.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const warnings = await import(lib('moderation/warnings.js'));
const captcha = await import(lib('captcha.js'));
const retryPolicy = await import(lib('captcha/retry-policy.js'));
const captchaKeyboard = await import(lib('captcha/keyboard.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

const calls = [];
const mockApi = {
  sendMessage: async (...args) => { calls.push(['sendMessage', ...args]); return { message_id: 1 }; },
  deleteMessage: async (...args) => { calls.push(['deleteMessage', ...args]); return true; },
  restrictChatMember: async (...args) => { calls.push(['restrictChatMember', ...args]); return true; },
  getChat: async () => ({ permissions: { can_send_messages: true } }),
  getChatMember: async () => ({ status: 'member', custom_title: '' }),
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

test('coverage: system-service patch, captcha-callback event, captcha-gate', async () => {
  // --- lib/system-service/patch.js ---
  {
    const prevFetch = globalThis.fetch;
    try {
      let res = await buildSystemPatch(null);
      check('patch: null body rejected', res.ok === false && res.code === 'api.expectedJson', JSON.stringify(res));

      res = await buildSystemPatch({ adminIds: 'bad' });
      check('patch: bad adminIds rejected', res.ok === false && res.code === 'api.admin.invalidId' && res.params?.item === 'bad', JSON.stringify(res));
      res = await buildSystemPatch({ adminIds: '123, 456' });
      check('patch: valid adminIds accepted', res.ok === true && JSON.stringify(res.patch.adminIds) === '[123,456]', JSON.stringify(res));

      res = await buildSystemPatch({ appUrl: 'ftp://bad' });
      check('patch: bad appUrl rejected', res.ok === false && res.code === 'api.system.invalidAppUrl', JSON.stringify(res));
      res = await buildSystemPatch({ appUrl: 'https://new.example/' });
      check('patch: valid appUrl normalized', res.ok === true && res.patch.appUrl === 'https://new.example', JSON.stringify(res));

      res = await buildSystemPatch({ newPassword: 'short' });
      check('patch: short password rejected', res.ok === false && res.code === 'api.system.passwordShort', JSON.stringify(res));
      res = await buildSystemPatch({ newPassword: 'password123' });
      check('patch: valid password accepted', res.ok === true && res.patch.newPassword === 'password123');
      res = await buildSystemPatch({ newPassword: '' });
      check('patch: empty password ignored', res.ok === true && !('newPassword' in res.patch));

      res = await buildSystemPatch({ webhookSecret: 'bad secret' });
      check('patch: bad webhookSecret rejected', res.ok === false && res.code === 'api.system.webhookSecretInvalid', JSON.stringify(res));
      res = await buildSystemPatch({ webhookSecret: 'secret_12345678' });
      check('patch: valid webhookSecret accepted', res.ok === true && res.patch.webhookSecret === 'secret_12345678');

      res = await buildSystemPatch({ setupSecret: 'x' });
      check('patch: bad setupSecret rejected', res.ok === false && res.code === 'api.system.setupSecretInvalid', JSON.stringify(res));
      res = await buildSystemPatch({ setupSecret: 'setup_12345678' });
      check('patch: valid setupSecret accepted', res.ok === true && res.patch.setupSecret === 'setup_12345678');

      res = await buildSystemPatch({ casApiKey: 'short' });
      check('patch: bad casApiKey rejected', res.ok === false && res.code === 'api.system.casKeyInvalid', JSON.stringify(res));
      res = await buildSystemPatch({ casApiKey: 'cas_key_12345' });
      check('patch: valid casApiKey accepted', res.ok === true && res.patch.casApiKey === 'cas_key_12345');

      res = await buildSystemPatch({ botToken: 'bad' });
      check('patch: bad botToken format rejected', res.ok === false && res.code === 'api.system.tokenFormatInvalid', JSON.stringify(res));

      const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
      globalThis.fetch = async () => jsonRes({ ok: false, description: 'Unauthorized' });
      res = await buildSystemPatch({ botToken: goodToken });
      check('patch: rejected botToken returned', res.ok === false && res.code === 'api.webhook.tokenRejected' && res.params?.desc === 'Unauthorized', JSON.stringify(res));

      globalThis.fetch = async () => jsonRes({ ok: true, result: { id: 123, username: 'test_bot', first_name: 'Bot' } });
      res = await buildSystemPatch({
        botToken: goodToken,
        appUrl: 'https://asb.example.vercel.app',
        adminIds: [1],
        webhookSecret: 'secret_12345678',
        setupSecret: '',
        casApiKey: '',
      });
      check('patch: valid full patch with bot verification', res.ok === true && res.patch.botToken === goodToken && res.patch.botUsername === 'test_bot' && res.patch.appUrl === 'https://asb.example.vercel.app' && res.patch.adminIds[0] === 1 && res.patch.webhookSecret === 'secret_12345678' && !('setupSecret' in res.patch) && !('casApiKey' in res.patch), JSON.stringify(res));
    } finally {
      globalThis.fetch = prevFetch;
    }
  }

  // --- lib/bot/events/captcha-callback.js ---
  {
    let pattern = null;
    let handler = null;
    registerCaptchaCallback({ callbackQuery: (re, fn) => { pattern = re; handler = fn; } });
    check('captcha event: registered with cap: pattern', pattern instanceof RegExp && pattern.test('cap:123:0') && !pattern.test('other'), String(pattern));
    check('captcha event: handler function registered', typeof handler === 'function');

    const answerCalls = [];
    const makeCtx = (overrides = {}) => ({
      api: mockApi,
      callbackQuery: {
        message: { chat: { id: -9500, title: 'Event Chat' } },
        from: { id: 600, is_bot: false, first_name: 'U' },
        data: 'cap:bad',
        ...(overrides.callbackQuery || {}),
      },
      answerCallbackQuery: async (payload) => { answerCalls.push(payload); return true; },
      ...overrides,
    });

    // Нет чата
    await handler(makeCtx({ callbackQuery: { message: null, from: { id: 600 }, data: 'cap:bad' } }));
    check('captcha event: missing chat answers', answerCalls.at(-1)?.text === 'Чат не найден.', JSON.stringify(answerCalls));

    // Некорректные данные
    await handler(makeCtx());
    check('captcha event: invalid callback data answered', answerCalls.at(-1)?.text === 'Некорректная кнопка.' && answerCalls.at(-1)?.show_alert === false, JSON.stringify(answerCalls));

    // Просроченная капча: handler вызывает processExpiredCaptchas
    const chatId = -9501;
    await chatdata.saveSettings(chatId, sanitizeSettings({ enabled: true, captcha: { enabled: true, failAction: 'none' } }));
    await store.setJSON(`captchas:${chatId}`, { 601: { exp: Date.now() - 1000, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'U', createdAt: 1 } });
    calls.length = 0;
    answerCalls.length = 0;
    await handler({
      api: mockApi,
      callbackQuery: {
        message: { chat: { id: chatId, title: 'Expired Chat' } },
        from: { id: 601, is_bot: false, first_name: 'U' },
        data: 'cap:601:0',
      },
      answerCallbackQuery: async (payload) => { answerCalls.push(payload); return true; },
    });
    check('captcha event: expired callback triggers cleanup', answerCalls.at(-1)?.text === 'Время вышло.' && answerCalls.at(-1)?.show_alert === true && !(await store.getJSON(`captchas:${chatId}`, {}))['601'] && calls.some((c) => c[0] === 'restrictChatMember'), JSON.stringify({ answerCalls, calls, map: await store.getJSON(`captchas:${chatId}`, {}) }));

    // Ошибка внутри обработчика
    answerCalls.length = 0;
    await handler(makeCtx({ callbackQuery: { message: { chat: { id: -9502, title: 'Err' } }, from: null, data: 'cap:1:0' } }));
    check('captcha event: internal error answered gracefully', answerCalls.at(-1)?.text === 'Ошибка, попробуйте позже.', JSON.stringify(answerCalls));
  }

  // --- lib/bot/messages/captcha-gate.js ---
  {
    calls.length = 0;
    const active = await blockIfPendingCaptcha({ api: mockApi, chatId: -9510, msg: { message_id: 15 }, pending: { expired: false } });
    check('captcha gate: active captcha deletes message', active === true && calls.some((c) => c[0] === 'deleteMessage' && c[1] === -9510 && c[2] === 15), JSON.stringify(calls));

    calls.length = 0;
    const expired = await blockIfPendingCaptcha({ api: mockApi, chatId: -9510, msg: { message_id: 16 }, pending: { expired: true } });
    check('captcha gate: expired captcha blocks without delete', expired === true && calls.length === 0, JSON.stringify(calls));

    calls.length = 0;
    const none = await blockIfPendingCaptcha({ api: mockApi, chatId: -9510, msg: { message_id: 17 }, pending: null });
    check('captcha gate: no pending allows message', none === false && calls.length === 0);
  }

  // --- lib/api/chat-access.js (resolveChat) ---
  {
    const chatId = -9600;
    await chatdata.saveChatInfo({ id: chatId, title: 'Access Chat', type: 'supergroup' }, { active: true });
    const noAuthReq = new Request('https://example.test/api/admin/chats/-9600');
    let res = await resolveChat(noAuthReq, String(chatId));
    check('resolveChat: unauthenticated -> 401', res.ok === false && res.status === 401 && res.body.error === 'Не авторизован.', JSON.stringify(res));

    const prevAdminIds = process.env.ADMIN_IDS;
    process.env.ADMIN_IDS = '123456';
    const globalSession = makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 });
    const globalCookie = serializeSessionCookie(globalSession).split(';')[0];
    const globalReq = () => new Request('https://example.test/api/admin/chats', { headers: { cookie: globalCookie } });
    res = await resolveChat(globalReq(), 'not-a-number');
    check('resolveChat: invalid id -> 400', res.ok === false && res.status === 400 && /Некорректный ID/.test(res.body.error), JSON.stringify(res));
    res = await resolveChat(globalReq(), '-96999');
    check('resolveChat: missing chat -> 404', res.ok === false && res.status === 404 && res.body.error === 'Чат не найден.', JSON.stringify(res));
    res = await resolveChat(globalReq(), String(chatId));
    check('resolveChat: global admin allowed', res.ok === true && res.chatId === String(chatId) && res.session?.uid === 123456, JSON.stringify(res));
    if (prevAdminIds === undefined) delete process.env.ADMIN_IDS;
    else process.env.ADMIN_IDS = prevAdminIds;

    const memberSession = makeSession({ uid: 456, name: 'Member', via: 'telegram', authVersion: 1 });
    const memberCookie = serializeSessionCookie(memberSession).split(';')[0];
    const memberReq = () => new Request('https://example.test/api/admin/chats', { headers: { cookie: memberCookie } });
    const origGetMember = mockApi.getChatMember;
    await store.kvDel(`member:${chatId}:456`);
    mockApi.getChatMember = async () => ({ status: 'member', custom_title: '' });
    res = await resolveChat(memberReq(), String(chatId));
    check('resolveChat: forbidden -> 403', res.ok === false && res.status === 403 && /Нет доступа/.test(res.body.error), JSON.stringify(res));

    await store.kvDel(`member:${chatId}:456`);
    mockApi.getChatMember = async () => { throw new Error('telegram down'); };
    res = await resolveChat(memberReq(), String(chatId));
    check('resolveChat: unknown access -> 503 ACCESS_UNKNOWN', res.ok === false && res.status === 503 && res.body.code === 'ACCESS_UNKNOWN' && /Не удалось проверить права/.test(res.body.error), JSON.stringify(res));
    mockApi.getChatMember = origGetMember;
  }

  // --- lib/moderation/warnings.js: все варианты buildWarnNotice ---
  {
    const user = { id: 1, first_name: 'U' };
    const nWarn = warnings.buildWarnNotice(user, 'спам', { punished: false, count: 1, max: 3 });
    const nErr = warnings.buildWarnNotice(user, 'спам', { punished: true, error: 'no rights', count: 3, max: 3 });
    const nMute = warnings.buildWarnNotice(user, 'спам', { punished: true, punishment: 'mute', muteMinutes: 30, count: 3, max: 3 });
    const nKick = warnings.buildWarnNotice(user, 'спам', { punished: true, punishment: 'kick', count: 3, max: 3 });
    const nBan = warnings.buildWarnNotice(user, 'спам', { punished: true, punishment: 'ban', count: 3, max: 3 });
    check('buildWarnNotice: warning', /предупреждение 1\/3/.test(nWarn) && /спам/.test(nWarn));
    check('buildWarnNotice: punishment error', /наказание не применено/.test(nErr));
    check('buildWarnNotice: mute/kick/ban', /мут на/.test(nMute) && /исключён/.test(nKick) && /забанен/.test(nBan), JSON.stringify({ nMute, nKick, nBan }));
  }

  // --- lib/captcha/expiry.js: retryAfter, restoreOnly, fallback restore failure ---
  {
    // retryAfter в будущем — запись пропускается
    const retryChat = -9610;
    await store.setJSON(`captchas:${retryChat}`, { 700: { exp: Date.now() - 1000, retryAfter: Date.now() + 60000, name: 'U' } });
    const retryProcessed = await captcha.processExpiredCaptchas({
      api: mockApi,
      chatId: retryChat,
      chatTitle: 'C',
      settings: sanitizeSettings({ captcha: { failAction: 'none' } }),
    });
    check('captcha expiry: retryAfter skips record for now', retryProcessed === 0 && Boolean((await store.getJSON(`captchas:${retryChat}`, {}))['700']));
    await store.kvDel(`captchas:${retryChat}`);

    // restoreOnly: ошибка -> backoff, затем успех без наказания
    const roChat = -9611;
    await store.kvDel(`chat:logs:${roChat}`);
    await store.setJSON(`captchas:${roChat}`, { 701: { exp: Date.now() - 1000, restoreOnly: true, name: 'U', messageId: 0 } });
    let restoreAttempts = 0;
    let failRestore = true;
    const roApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => {
        restoreAttempts++;
        if (failRestore) throw new Error('restore fail');
        return true;
      },
      deleteMessage: async () => true,
      sendMessage: async () => ({ message_id: 1 }),
      banChatMember: async () => true,
      unbanChatMember: async () => true,
    };
    const kickSettings = sanitizeSettings({ captcha: { failAction: 'kick' } });
    let roProcessed = await captcha.processExpiredCaptchas({ api: roApi, chatId: roChat, chatTitle: 'C', settings: kickSettings });
    let roMap = await store.getJSON(`captchas:${roChat}`, {});
    check('captcha expiry: restoreOnly failure sets backoff', roProcessed === 0 && roMap['701']?.attempts === 1 && roMap['701']?.retryAfter > Date.now() && restoreAttempts === 1, JSON.stringify(roMap));
    roMap['701'].retryAfter = 0;
    await store.setJSON(`captchas:${roChat}`, roMap);
    failRestore = false;
    roProcessed = await captcha.processExpiredCaptchas({ api: roApi, chatId: roChat, chatTitle: 'C', settings: kickSettings });
    const roLogs = await chatdata.getLogs(roChat);
    check('captcha expiry: restoreOnly retry succeeds without punishment', roProcessed === 1 && !(await store.getJSON(`captchas:${roChat}`, {}))['701'] && roLogs.some((l) => l.type === 'captcha_fail') && restoreAttempts === 2, JSON.stringify({ roProcessed, roLogs, restoreAttempts }));

    // Исчерпание попыток + fallback restore не удался -> лог/уведомление
    const failChat = -9612;
    await store.kvDel(`chat:logs:${failChat}`);
    await store.setJSON(`captchas:${failChat}`, { 702: { exp: Date.now() - 1000, name: 'U', messageId: 0 } });
    const alerts = [];
    const failApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => { throw new Error('unmute denied'); },
      banChatMember: async () => { throw new Error('kick denied'); },
      unbanChatMember: async () => true,
      deleteMessage: async () => true,
      sendMessage: async (chatId, text, options) => { alerts.push({ chatId, text, options }); return { message_id: 1 }; },
    };
    for (let i = 0; i < 5; i++) {
      const m = await store.getJSON(`captchas:${failChat}`, {});
      if (m['702']) m['702'].retryAfter = 0;
      await store.setJSON(`captchas:${failChat}`, m);
      await captcha.processExpiredCaptchas({ api: failApi, chatId: failChat, chatTitle: 'C', settings: kickSettings });
    }
    const failLogs = await chatdata.getLogs(failChat);
    const failLog = failLogs.find((l) => l.type === 'captcha_fail');
    check('captcha expiry: fallback restore failure reported', Boolean(failLog) && /Снять ограничения повторно не удалось/.test(failLog.reason || '') && alerts.some((a) => /Капча не пройдена/.test(a.text)), JSON.stringify({ failLog, alerts }));
    await store.kvDel(`captchas:${failChat}`);
  }

  // --- lib/store/locks.js: ошибка хранилища и isLockTimeout ---
  {
    const prevFetch = globalThis.fetch;
    try {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 't';
      globalThis.fetch = async () => { throw new Error('redis down'); };
      let fnCalled = false;
      const result = await store.withLock('lock:storage-error', async () => { fnCalled = true; return 'done'; }, { waitMs: 20 });
      check('withLock: storage error still executes fn', result === 'done' && fnCalled === true);
      let fnErr = null;
      try {
        await store.withLock('lock:storage-error-2', async () => { throw new Error('fn boom'); }, { waitMs: 20 });
      } catch (error) {
        fnErr = error;
      }
      check('withLock: fn error propagates', /fn boom/.test(String(fnErr)));
      check('isLockTimeout helper', store.isLockTimeout({ code: 'LOCK_TIMEOUT' }) === true && store.isLockTimeout(new Error('x')) === false);
    } finally {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      globalThis.fetch = prevFetch;
    }
  }

  // --- warnings.warnUser: default reason / успех / сохранение предупреждений ---
  {
    const chatId = -9730;
    const settingsBan = sanitizeSettings({ warnings: { max: 1, action: 'ban', muteMinutes: 30, expireDays: 14 } });
    const callsList = [];
    const w = await warnings.warnUser({
      api: { banChatMember: async (...args) => { callsList.push(args); return true; } },
      chatId,
      settings: settingsBan,
      user: { id: 1, first_name: 'U' },
      reason: '',
    });
    check('warnUser: default reason, ban success clears warns', w.punished === true && w.count === 1 && w.max === 1 && w.punishment === 'ban' && (await chatdata.getWarns(chatId, 1, 14)).length === 0 && callsList.length === 1, JSON.stringify(w));

    const settingsMute = sanitizeSettings({ warnings: { max: 2, action: 'mute', muteMinutes: 30, expireDays: 14 } });
    const w1 = await warnings.warnUser({
      api: { restrictChatMember: async () => true },
      chatId,
      settings: settingsMute,
      user: { id: 2, first_name: 'V' },
      reason: 'первое',
      filter: 'links',
    });
    check('warnUser: below limit saves warning', w1.punished === false && w1.count === 1 && w1.max === 2 && (await chatdata.getWarns(chatId, 2, 14)).length === 1, JSON.stringify(w1));
  }

  // --- captcha retry-policy ---
  {
    const d1 = retryPolicy.captchaRetryDelay(1);
    const d6 = retryPolicy.captchaRetryDelay(6);
    const d0 = retryPolicy.captchaRetryDelay(0);
    const dNeg = retryPolicy.captchaRetryDelay(-5);
    const rec = retryPolicy.buildRetryCaptchaRecord({ exp: 1, name: 'U' }, 2, 1000);
    const rec0 = retryPolicy.buildRetryCaptchaRecord({}, -2, 1000);
    check('captcha retry-policy: delay cap and record builder', d1 === 60000 && d6 === 1800000 && rec.attempts === 2 && rec.retryAfter === 1000 + 120000 && rec.name === 'U', JSON.stringify({ d1, d6, rec }));
    check('captcha retry-policy: zero/negative attempts clamp to base delay', d0 === 60000 && dNeg === 60000 && rec0.retryAfter === 61000 && rec0.attempts === -2, JSON.stringify({ d0, dNeg, rec0 }));
  }

  // --- captcha keyboard ---
  {
    const kb = captchaKeyboard.buildCaptchaKeyboard(777, ['A', 'B']);
    const opts = captchaKeyboard.buildCaptchaMessageOptions({ userId: 777, opts: ['A', 'B'], replyTo: 55 });
    const optsNoReply = captchaKeyboard.buildCaptchaMessageOptions({ userId: 777, opts: ['A'], replyTo: null });
    check('captcha keyboard: builds callback buttons', kb.inline_keyboard?.[0]?.length === 2 && kb.inline_keyboard[0][0].text === 'A' && kb.inline_keyboard[0][0].callback_data === 'cap:777:0' && kb.inline_keyboard[0][1].callback_data === 'cap:777:1', JSON.stringify(kb));
    check('captcha keyboard: message options include reply parameters only when replyTo', opts.parse_mode === 'HTML' && opts.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === 'cap:777:0' && opts.reply_parameters?.message_id === 55 && !('reply_parameters' in optsNoReply), JSON.stringify({ opts, optsNoReply }));
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL EXTRA P1/P2 TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
