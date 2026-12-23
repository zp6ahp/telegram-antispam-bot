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
      check('patch: null body rejected', res.ok === false && /JSON/.test(res.error), JSON.stringify(res));

      res = await buildSystemPatch({ adminIds: 'bad' });
      check('patch: bad adminIds rejected', res.ok === false && /ID/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ adminIds: '123, 456' });
      check('patch: valid adminIds accepted', res.ok === true && JSON.stringify(res.patch.adminIds) === '[123,456]', JSON.stringify(res));

      res = await buildSystemPatch({ appUrl: 'ftp://bad' });
      check('patch: bad appUrl rejected', res.ok === false && /адрес/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ appUrl: 'https://new.example/' });
      check('patch: valid appUrl normalized', res.ok === true && res.patch.appUrl === 'https://new.example', JSON.stringify(res));

      res = await buildSystemPatch({ newPassword: 'short' });
      check('patch: short password rejected', res.ok === false && /Пароль/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ newPassword: 'password123' });
      check('patch: valid password accepted', res.ok === true && res.patch.newPassword === 'password123');
      res = await buildSystemPatch({ newPassword: '' });
      check('patch: empty password ignored', res.ok === true && !('newPassword' in res.patch));

      res = await buildSystemPatch({ webhookSecret: 'bad secret' });
      check('patch: bad webhookSecret rejected', res.ok === false && /Секрет вебхука/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ webhookSecret: 'secret_12345678' });
      check('patch: valid webhookSecret accepted', res.ok === true && res.patch.webhookSecret === 'secret_12345678');

      res = await buildSystemPatch({ setupSecret: 'x' });
      check('patch: bad setupSecret rejected', res.ok === false && /Секрет настройки/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ setupSecret: 'setup_12345678' });
      check('patch: valid setupSecret accepted', res.ok === true && res.patch.setupSecret === 'setup_12345678');

      res = await buildSystemPatch({ casApiKey: 'short' });
      check('patch: bad casApiKey rejected', res.ok === false && /CAS/.test(res.error), JSON.stringify(res));
      res = await buildSystemPatch({ casApiKey: 'cas_key_12345' });
      check('patch: valid casApiKey accepted', res.ok === true && res.patch.casApiKey === 'cas_key_12345');

      res = await buildSystemPatch({ botToken: 'bad' });
      check('patch: bad botToken format rejected', res.ok === false && /формат токена/.test(res.error), JSON.stringify(res));

      const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
      globalThis.fetch = async () => jsonRes({ ok: false, description: 'Unauthorized' });
      res = await buildSystemPatch({ botToken: goodToken });
      check('patch: rejected botToken returned', res.ok === false && /Telegram отклонил/.test(res.error), JSON.stringify(res));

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

  console.log(fails ? `\n${fails} FAILED` : '\nALL EXTRA P1/P2 TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
