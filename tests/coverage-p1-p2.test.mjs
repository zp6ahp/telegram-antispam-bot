import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
const { validateInitData, sessionFromTelegramUser } = await import(lib('auth/telegram.js'));
const { handleCaptchaCallback } = await import(lib('captcha/callback.js'));
const { validateSetupInput } = await import(lib('setup/validation.js'));
const { completeSetup } = await import(lib('setup/complete.js'));
const scan = await import(lib('store/scan.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });
const apiCalls = [];
const mockApi = {
  sendMessage: async (...args) => { apiCalls.push(['sendMessage', ...args]); return { message_id: 1 }; },
  getChatMember: async () => ({ status: 'member', custom_title: '' }),
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

test('coverage: auth/telegram, captcha/callback, setup validation/complete, store/scan', async () => {
  await store.kvDel('app:config');

  // --- lib/auth/telegram.js ---
  {
    const token = process.env.BOT_TOKEN;
    const signInitData = (params) => {
      const pairs = Object.entries(params)
        .map(([k, v]) => [k, String(v)])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      const dcs = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
      const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
      const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
      return new URLSearchParams({ ...Object.fromEntries(pairs), hash }).toString();
    };
    const now = Math.floor(Date.now() / 1000);
    const user = { id: 777, first_name: 'Test', last_name: 'User', username: 'tester' };
    const validData = signInitData({ auth_date: now, query_id: 'q1', user: JSON.stringify(user) });
    const valid = await validateInitData(validData);
    check('validateInitData: valid initData returns user', valid?.id === 777 && valid?.username === 'tester', JSON.stringify(valid));
    check('validateInitData: tampered payload rejected', (await validateInitData(validData.replace('Test', 'Hack'))) === null);
    const oldData = signInitData({ auth_date: now - 25 * 3600, user: JSON.stringify(user) });
    check('validateInitData: stale auth_date rejected', (await validateInitData(oldData)) === null);
    const futureData = signInitData({ auth_date: now + 300, user: JSON.stringify(user) });
    check('validateInitData: future auth_date rejected', (await validateInitData(futureData)) === null);
    check('validateInitData: missing hash rejected', (await validateInitData('auth_date=1&user=%7B%7D')) === null);
    const badUser = signInitData({ auth_date: now, user: 'not-json' });
    check('validateInitData: invalid user JSON rejected', (await validateInitData(badUser)) === null);
    const emptyUser = signInitData({ auth_date: now, user: '{}' });
    check('validateInitData: user without id rejected', (await validateInitData(emptyUser)) === null);
    const prevToken = process.env.BOT_TOKEN;
    delete process.env.BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    check('validateInitData: missing bot token rejected', (await validateInitData(validData)) === null);
    process.env.BOT_TOKEN = prevToken;

    const session = sessionFromTelegramUser(user, { authVersion: 3 });
    check('sessionFromTelegramUser: builds session', session.uid === 777 && session.name === 'Test User' && session.via === 'telegram' && session.av === 3 && Boolean(session.sid) && session.exp > Date.now(), JSON.stringify(session));
  }

  // --- lib/captcha/callback.js ---
  {
    const chatId = -9400;
    const settings = sanitizeSettings({ enabled: true, captcha: { enabled: true }, sandbox: { enabled: true } });
    await chatdata.saveSettings(chatId, settings);
    let restoreFail = false;
    const cbApi = {
      getChat: async () => ({ permissions: { can_send_messages: true } }),
      restrictChatMember: async () => {
        if (restoreFail) throw new Error('CHAT_ADMIN_REQUIRED');
        return true;
      },
      deleteMessage: async (c, m) => { apiCalls.push(['deleteMessage', c, m]); return true; },
      sendMessage: async (...args) => { apiCalls.push(['sendMessage', ...args]); return { message_id: 1 }; },
    };
    const base = { api: cbApi, chatId, chatTitle: 'C' };

    let res = await handleCaptchaCallback({ ...base, user: { id: 500, is_bot: false, first_name: 'U' }, data: 'bad' });
    check('captcha callback: invalid data', res.answer === 'Некорректная кнопка.' && res.alert === false, JSON.stringify(res));

    await store.setJSON(`captchas:${chatId}`, { 500: { exp: Date.now() + 60000, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'U', createdAt: Date.now() } });
    res = await handleCaptchaCallback({ ...base, user: { id: 501, is_bot: false, first_name: 'Other' }, data: 'cap:500:0' });
    check('captcha callback: foreign user rejected', /чужая капча/.test(res.answer) && res.alert === false, JSON.stringify(res));

    res = await handleCaptchaCallback({ ...base, user: { id: 502, is_bot: false, first_name: 'U' }, data: 'cap:502:0' });
    check('captcha callback: missing record', /уже неактивна/.test(res.answer), JSON.stringify(res));

    // Просроченная капча
    await store.setJSON(`captchas:${chatId}`, { 503: { exp: Date.now() - 1000, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'U', createdAt: 1 } });
    res = await handleCaptchaCallback({ ...base, user: { id: 503, is_bot: false, first_name: 'U' }, data: 'cap:503:0' });
    check('captcha callback: expired record returns expired flag', res.expired === true && /Время вышло/.test(res.answer), JSON.stringify(res));
    check('captcha callback: expired record kept', Boolean((await store.getJSON(`captchas:${chatId}`, {}))['503']));

    // Неверный индекс и неверный ответ
    await store.setJSON(`captchas:${chatId}`, { 504: { exp: Date.now() + 60000, mode: 'button', opts: ['a', 'b'], ans: 0, messageId: 0, name: 'U', createdAt: Date.now() } });
    res = await handleCaptchaCallback({ ...base, user: { id: 504, is_bot: false, first_name: 'U' }, data: 'cap:504:5' });
    check('captcha callback: invalid option index', /Неверная кнопка/.test(res.answer), JSON.stringify(res));
    res = await handleCaptchaCallback({ ...base, user: { id: 504, is_bot: false, first_name: 'U' }, data: 'cap:504:1' });
    check('captcha callback: wrong answer alerts', res.alert === true && /Неверно/.test(res.answer), JSON.stringify(res));

    // Успешный ответ: restore, удаление сообщения, статистика, лог, песочница
    await store.setJSON(`captchas:${chatId}`, { 505: { exp: Date.now() + 60000, mode: 'button', opts: ['a', 'b'], ans: 0, messageId: 77, name: 'U', createdAt: Date.now() } });
    await store.kvDel(`member:${chatId}:505`);
    apiCalls.length = 0;
    res = await handleCaptchaCallback({ ...base, user: { id: 505, is_bot: false, first_name: 'U' }, data: 'cap:505:0' });
    const statsAfter = await chatdata.getStats(chatId);
    const logsAfter = await chatdata.getLogs(chatId);
    const trustRec = await store.getJSON(`trust:${chatId}:505`, null);
    check('captcha callback: correct answer passes and cleans up', res.passed === true && res.alert === false && !(await store.getJSON(`captchas:${chatId}`, {}))['505'] && apiCalls.some((c) => c[0] === 'deleteMessage' && c[2] === 77) && statsAfter.captchaPass >= 1 && logsAfter.some((l) => l.type === 'captcha_pass') && Boolean(trustRec), JSON.stringify({ res, statsAfter, logsAfter, trustRec }));

    // Ошибка restore после правильного ответа: запись возвращается
    restoreFail = true;
    await store.setJSON(`captchas:${chatId}`, { 506: { exp: Date.now() + 60000, mode: 'button', opts: ['a'], ans: 0, messageId: 78, name: 'U', createdAt: Date.now() } });
    res = await handleCaptchaCallback({ ...base, user: { id: 506, is_bot: false, first_name: 'U' }, data: 'cap:506:0' });
    check('captcha callback: restore failure returns record and alert', res.alert === true && /Не удалось снять ограничения/.test(res.answer) && Boolean((await store.getJSON(`captchas:${chatId}`, {}))['506']), JSON.stringify(res));
    restoreFail = false;

    // Отключённая капча: снимаем ограничения без наказания
    await chatdata.saveSettings(chatId, { enabled: false, captcha: { enabled: false } });
    await store.setJSON(`captchas:${chatId}`, { 507: { exp: Date.now() + 60000, mode: 'button', opts: ['a'], ans: 0, messageId: 79, name: 'U', createdAt: Date.now() } });
    apiCalls.length = 0;
    res = await handleCaptchaCallback({ ...base, user: { id: 507, is_bot: false, first_name: 'U' }, data: 'cap:507:0' });
    check('captcha callback: disabled captcha removes record and restores', res.alert === false && /отключена/.test(res.answer) && !(await store.getJSON(`captchas:${chatId}`, {}))['507'] && apiCalls.some((c) => c[0] === 'deleteMessage' && c[2] === 79), JSON.stringify({ res, apiCalls }));

    // Отключённая капча + ошибка restore: запись возвращается
    restoreFail = true;
    await store.setJSON(`captchas:${chatId}`, { 508: { exp: Date.now() + 60000, mode: 'button', opts: ['a'], ans: 0, messageId: 80, name: 'U', createdAt: Date.now() } });
    res = await handleCaptchaCallback({ ...base, user: { id: 508, is_bot: false, first_name: 'U' }, data: 'cap:508:0' });
    check('captcha callback: disabled restore failure keeps record', res.alert === true && Boolean((await store.getJSON(`captchas:${chatId}`, {}))['508']), JSON.stringify(res));
    restoreFail = false;
    await store.kvDel(`captchas:${chatId}`);
  }

  // --- lib/setup/validation.js ---
  {
    const prevFirst = process.env.FIRST_RUN_PASSWORD;
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFetch = globalThis.fetch;
    try {
      process.env.FIRST_RUN_PASSWORD = 'code123';
      let res = await validateSetupInput(null);
      check('setup validation: null body', res.ok === false && res.status === 400, JSON.stringify(res));
      res = await validateSetupInput({ setupCode: 'wrong', password: 'password123', adminIds: '' });
      check('setup validation: wrong code', res.ok === false && res.status === 403, JSON.stringify(res));
      res = await validateSetupInput({ setupCode: 'code123', password: 'short', adminIds: '' });
      check('setup validation: short password', res.ok === false && res.status === 400, JSON.stringify(res));
      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: 'abc' });
      check('setup validation: bad admin ids', res.ok === false && res.status === 400, JSON.stringify(res));
      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: '1', botToken: 'bad' });
      check('setup validation: bad token format', res.ok === false && res.status === 400 && res.code === 'api.webhook.tokenFormatExpected', JSON.stringify(res));

      const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
      globalThis.fetch = async () => jsonRes({ ok: false, description: 'Unauthorized' });
      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: '1', botToken: goodToken });
      check('setup validation: rejected token', res.ok === false && res.status === 400 && res.code === 'api.webhook.tokenRejected' && res.params?.desc === 'Unauthorized', JSON.stringify(res));

      globalThis.fetch = async () => { throw new Error('network'); };
      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: '1', botToken: goodToken });
      check('setup validation: network token check error', res.ok === false && res.status === 400 && res.code === 'api.webhook.unreachable', JSON.stringify(res));

      globalThis.fetch = async () => jsonRes({ ok: true, result: { id: 123, username: 'test_bot', first_name: 'Bot' } });
      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: '123, 456', botToken: goodToken });
      check('setup validation: valid with token', res.ok === true && res.data.botUsername === 'test_bot' && res.data.botId === 123 && JSON.stringify(res.data.adminIds) === '[123,456]', JSON.stringify(res));

      res = await validateSetupInput({ setupCode: 'code123', password: 'password123', adminIds: '' });
      check('setup validation: valid without token', res.ok === true && res.data.botToken === '' && res.data.adminIds.length === 0, JSON.stringify(res));

      delete process.env.FIRST_RUN_PASSWORD;
      delete process.env.FIRST_RUN_PIN;
      delete process.env.SETUP_SECRET;
      delete process.env.CRON_SECRET;
      process.env.NODE_ENV = 'production';
      res = await validateSetupInput({ setupCode: '2468', password: 'password123', adminIds: '' });
      check('setup validation: production requires configured code', res.ok === false && res.status === 403 && res.code === 'api.setup.disabled', JSON.stringify(res));
    } finally {
      globalThis.fetch = prevFetch;
      if (prevFirst === undefined) delete process.env.FIRST_RUN_PASSWORD;
      else process.env.FIRST_RUN_PASSWORD = prevFirst;
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  }

  // --- lib/setup/complete.js ---
  {
    const prevFetch = globalThis.fetch;
    const prevBot = process.env.BOT_TOKEN;
    try {
      await store.kvDel('app:config');
      // Уже настроено -> 409
      await store.setJSON('app:config', { version: 1, updatedAt: 1, adminIds: [], adminIdsConfigured: true, authVersion: 1, secrets: { v: 1, iv: 'x', tag: 'x', data: 'x' } });
      let res = await completeSetup({ password: 'password123', adminIds: [], botToken: '', botUsername: '', botId: 0 });
      check('setup complete: existing config returns 409', res.ok === false && res.status === 409, JSON.stringify(res));
      await store.kvDel('app:config');

      // Успех без токена бота
      delete process.env.BOT_TOKEN;
      delete process.env.TELEGRAM_BOT_TOKEN;
      res = await completeSetup({ password: 'password123', adminIds: [], botToken: '', botUsername: '', botId: 0 });
      check('setup complete: success without bot token', res.ok === true && res.freshConfig.adminPasswordSet === true && res.webhookResult?.skipped === true, JSON.stringify({ ok: res.ok, status: res.status, webhookResult: res.webhookResult }));
      await store.kvDel('app:config');

      // Успех с токеном и применением вебхука
      process.env.BOT_TOKEN = '123:test';
      globalThis.__asbApi = {
        setWebhook: async () => true,
        setMyCommands: async () => true,
        getWebhookInfo: async () => ({ url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0 }),
      };
      globalThis.__asbApiToken = '123:test';
      res = await completeSetup({ password: 'password123', adminIds: [123], botToken: '123:test', botUsername: 'test_bot', botId: 123 });
      check('setup complete: success with webhook', res.ok === true && res.webhookResult?.ok === true && res.freshConfig.botToken === '123:test', JSON.stringify({ ok: res.ok, status: res.status, webhookResult: res.webhookResult }));
      await store.kvDel('app:config');

      // Ошибка хранилища при первичной настройке -> 500
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 't';
      globalThis.fetch = async () => { throw new Error('redis down'); };
      res = await completeSetup({ password: 'password123', adminIds: [], botToken: '', botUsername: '', botId: 0 });
      check('setup complete: storage error returns 500', res.ok === false && res.status === 500 && Boolean(res.cause), JSON.stringify({ ok: res.ok, status: res.status }));
    } finally {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      globalThis.fetch = prevFetch;
      if (prevBot === undefined) delete process.env.BOT_TOKEN;
      else process.env.BOT_TOKEN = prevBot;
      globalThis.__asbApi = mockApi;
      globalThis.__asbApiToken = '123:test';
      await store.kvDel('app:config');
    }
  }

  // --- lib/store/scan.js ---
  {
    await store.kvDel('scan:t1:a', 'scan:t1:b', 'scan:t2:a', 'scan:renamed');
    await store.setJSON('scan:t1:a', { v: 1 }, 60);
    await store.setJSON('scan:t1:b', { v: 2 }, 60);
    await store.setJSON('scan:t2:a', { v: 3 }, 60);
    const keys1 = await scan.kvKeys('scan:t1:*');
    const keys2 = await scan.kvKeys('scan:t?:a');
    check('scan: memory kvKeys glob', keys1.length === 2 && keys1.includes('scan:t1:a') && keys1.includes('scan:t1:b') && keys2.length === 2, JSON.stringify({ keys1, keys2 }));
    check('scan: kvRename missing returns false', (await scan.kvRename('scan:missing', 'scan:renamed')) === false);
    check('scan: kvRename same key returns true', (await scan.kvRename('scan:t1:a', 'scan:t1:a')) === true);
    const renamed = await scan.kvRename('scan:t1:a', 'scan:renamed');
    check('scan: kvRename moves value', renamed === true && (await store.getJSON('scan:renamed', null))?.v === 1 && (await store.kvGet('scan:t1:a')) === null);
    await store.kvDel('scan:t1:b', 'scan:t2:a', 'scan:renamed');

    const origFetch = globalThis.fetch;
    try {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 't';
      const cmds = [];
      globalThis.fetch = async (url, init) => {
        const [cmd] = JSON.parse(init.body);
        cmds.push(cmd);
        if (cmd[0] === 'SCAN') {
          const res = cmd[1] === '0' ? [['0', ['rkey1', 'rkey2']]] : [];
          return { ok: true, status: 200, json: async () => res.map((r) => ({ result: r })) };
        }
        if (cmd[0] === 'RENAME') {
          if (cmd[1] === 'missing') return { ok: true, status: 200, json: async () => [{ error: 'ERR no such key' }] };
          return { ok: true, status: 200, json: async () => [{ result: 'OK' }] };
        }
        return { ok: true, status: 200, json: async () => [{ result: null }] };
      };
      const redisKeys = await scan.kvKeys('rkey*');
      const missingRename = await scan.kvRename('missing', 'newkey');
      const okRename = await scan.kvRename('rkey1', 'rkey2');
      check('scan: Redis SCAN/RENAME paths', JSON.stringify(redisKeys) === '["rkey1","rkey2"]' && missingRename === false && okRename === true && cmds.some((c) => c[0] === 'SCAN'), JSON.stringify({ redisKeys, missingRename, okRename, cmds }));
    } finally {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      globalThis.fetch = origFetch;
    }
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL P1/P2 COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
