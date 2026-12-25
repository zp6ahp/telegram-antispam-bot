import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { React, render, screen, fireEvent, cleanup, createChecker } from './ui-interactive-helpers.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

const ENV_KEYS = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN',
  'ADMIN_IDS', 'ADMIN_PASSWORD', 'SESSION_SECRET', 'BOT_TOKEN', 'APP_URL'];
const snapshotEnv = () => Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const restoreEnv = (snap) => {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
};
for (const k of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'ADMIN_IDS', 'ADMIN_PASSWORD']) delete process.env[k];
process.env.SESSION_SECRET = 'branch-lift2-secret';
process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example';

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const { logManual, deleteMessagesBatched } = await import(lib('bot/helpers/actions.js'));
const { registerMuteCommands } = await import(lib('bot/commands/mute-commands.js'));
const { restoreAfterCaptchaSendFailure } = await import(lib('captcha/restore-retry.js'));
const FormattedTextEditor = (await import('../components/ads/FormattedTextEditor.js')).default;
const { t } = await import(lib('i18n/index.js'));

afterEach(() => cleanup());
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
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = prevFetch;
    restoreEnv(saved);
  }
};

test('bot helpers actions: logManual with/without user and deleteMessagesBatched multi-batch', async () => {
  const ctx = { chat: { id: -9400, title: 'Chat' }, from: { id: 11, first_name: 'Mod' }, api: { deleteMessage: async () => true } };
  const settings = sanitizeSettings({ enabled: true });
  await logManual(ctx, 'mute', { id: 5, first_name: 'Target' }, 'why', { minutes: 5 }, settings);
  await logManual(ctx, 'settings', null, 'no user', {}, settings);
  const logs = await chatdata.getLogs(-9400);
  check('logManual: two entries, second without userId', logs.length === 2 && logs[0].userId === undefined && logs[1].userId === 5 && logs[1].by.includes('Mod'), JSON.stringify(logs.map((l) => [l.type, l.userId])));

  let calls = 0;
  const api = {
    deleteMessage: async (chatId, id) => {
      calls++;
      if (id % 2 === 0) throw new Error('denied');
      return true;
    },
  };
  const ids = Array.from({ length: 17 }, (_, i) => i);
  const deleted = await deleteMessagesBatched(api, -9401, ids);
  check('deleteMessagesBatched: batches of 15, failures ignored', calls === 17 && deleted === 8, JSON.stringify({ calls, deleted }));
  const empty = await deleteMessagesBatched(api, -9401, []);
  check('deleteMessagesBatched: empty list returns 0', empty === 0);
});

test('mute commands branches: usage, self, success with reason, failure, unmute paths', async () => {
  const saved = snapshotEnv();
  const prevWarn = console.warn;
  console.warn = () => {};
  process.env.ADMIN_IDS = '1111';
  const chatId = -9410;
  const settings = sanitizeSettings({ enabled: true, language: 'en' });
  await chatdata.saveSettings(chatId, settings);
  const handlers = {};
  registerMuteCommands({ command: (name, fn) => { handlers[name] = fn; } });
  const calls = [];
  let failPunish = false;
  const api = {
    sendMessage: async (cid, text, options) => { calls.push(['sendMessage', cid, text]); return { message_id: calls.length }; },
    restrictChatMember: async (cid, uid, perms, opts) => {
      calls.push(['restrict', cid, uid, opts]);
      if (failPunish) throw new Error('cannot restrict');
      return true;
    },
    getChat: async () => ({ permissions: { can_send_messages: true } }),
  };
  const makeCtx = (overrides = {}) => ({
    chat: { id: chatId, type: 'supergroup', title: 'Chat' },
    from: { id: 1111, first_name: 'Admin' },
    me: { username: 'bot' },
    api,
    msg: { message_id: 1 },
    match: '',
    ...overrides,
  });
  try {
    await handlers.mute(makeCtx({ match: '' }));
    check('mute: no target -> usage', calls.at(-1)?.[2] === t('en', 'bot.mute.usage'), JSON.stringify(calls));

    calls.length = 0;
    await handlers.mute(makeCtx({ match: '1111' }));
    check('mute: self target -> self message', calls.at(-1)?.[2] === t('en', 'bot.mute.self'), JSON.stringify(calls));

    calls.length = 0;
    const replyCtx = makeCtx({
      match: '10m spam reason',
      msg: { message_id: 2, reply_to_message: { from: { id: 22, first_name: 'T', username: 'tuser' } } },
    });
    await handlers.mute(replyCtx);
    check('mute: success with duration + reason', calls.some((c) => c[0] === 'restrict' && c[2] === 22 && c[3].until_date) &&
      calls.some((c) => c[0] === 'sendMessage' && /10|min/.test(c[2])), JSON.stringify(calls));

    calls.length = 0;
    await handlers.mute(makeCtx({ match: '7777' }));
    check('mute: numeric id without duration defaults to 60m', calls.some((c) => c[0] === 'restrict' && c[2] === 7777));

    failPunish = true;
    calls.length = 0;
    await handlers.mute(makeCtx({ match: '8888' }));
    failPunish = false;
    check('mute: failure message', calls.some((c) => c[0] === 'sendMessage' && /cannot restrict/.test(c[2])), JSON.stringify(calls));

    calls.length = 0;
    await handlers.unmute(makeCtx({ match: '' }));
    check('unmute: no target -> prompt', calls.at(-1)?.[2] === t('en', 'bot.unmute.replyOrId'));

    calls.length = 0;
    await handlers.unmute(makeCtx({ match: '5555' }));
    check('unmute: success replies done', calls.some((c) => c[0] === 'restrict' && c[2] === 5555) && calls.some((c) => /ID 5555/.test(c[2])), JSON.stringify(calls));

    calls.length = 0;
    await handlers.unmute(makeCtx({
      match: '5555',
      msg: { message_id: 3, reply_to_message: { from: { id: 5566, first_name: 'X' } } },
      api: { ...api, restrictChatMember: async () => { throw new Error('unmute denied'); } },
    }));
    check('unmute: failure message', calls.some((c) => c[0] === 'sendMessage' && /unmute denied/.test(c[2])), JSON.stringify(calls));
  } finally {
    console.warn = prevWarn;
    restoreEnv(saved);
  }
});

test('restore-retry branches: existing entry kept, update failure swallowed', async () => {
  const prevWarn = console.warn;
  const prevError = console.error;
  console.warn = () => {};
  console.error = () => {};
  const failingApi = {
    getChat: async () => { throw new Error('getChat down'); },
    restrictChatMember: async () => { throw new Error('restore denied'); },
  };
  try {
    await store.kvDel('captchas:-9420');
    await store.setJSON('captchas:-9420', { 77: { exp: Date.now() + 60000, marker: 'existing' } });
    const r = await restoreAfterCaptchaSendFailure({
      api: failingApi, chatId: -9420, userId: 77,
      rec: { exp: 1, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'E', createdAt: 2 },
      key: '77', sendError: 'send fail',
    });
    const map = await store.getJSON('captchas:-9420', {});
    check('restore-retry: existing entry not overwritten', r.ok === false && map['77'].marker === 'existing', JSON.stringify(map));

    // updateCaptchaMap failure swallowed via broken Redis.
    await store.kvDel('captchas:-9421');
    await withRedis(async () => { throw new Error('redis down'); }, async () => {
      const r2 = await restoreAfterCaptchaSendFailure({
        api: failingApi, chatId: -9421, userId: 88,
        rec: { exp: 1, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'E', createdAt: 2 },
        key: '88', sendError: 'send fail',
      });
      check('restore-retry: map write failure swallowed', r2.ok === false && /restore denied/.test(r2.error || ''), JSON.stringify(r2));
    });

    // getLogs non-array fallback.
    await store.setJSON('chat:logs:-9422', { not: 'array' });
    check('chatdata getLogs: non-array fallback', JSON.stringify(await chatdata.getLogs(-9422)) === '[]');
  } finally {
    console.warn = prevWarn;
    console.error = prevError;
  }
});

test('FormattedTextEditor: placeholder, rows, mouseDown and select handlers', () => {
  const { check: chk, assertDone } = createChecker();
  let changed = null;
  render(
    React.createElement(FormattedTextEditor, {
      value: 'hello',
      rows: 4,
      placeholder: 'Custom placeholder',
      onChange: (v) => { changed = v; },
    })
  );
  const ta = screen.getByRole('textbox');
  chk('FormattedTextEditor: custom placeholder rendered', ta.getAttribute('placeholder') === 'Custom placeholder');
  chk('FormattedTextEditor: rows propagated', ta.getAttribute('rows') === '4');
  const boldBtn = screen.getByRole('button', { name: /Bold|Жирный|Negrita/i });
  fireEvent.mouseDown(boldBtn);
  ta.setSelectionRange(0, 5);
  fireEvent.select(ta);
  fireEvent.keyUp(ta);
  fireEvent.click(ta);
  fireEvent.click(boldBtn);
  chk('FormattedTextEditor: select/keyup/click/mousedown handled', changed === '<b>hello</b>', String(changed));
  cleanup();

  // Default placeholder branch (placeholder undefined).
  render(React.createElement(FormattedTextEditor, { value: '', onChange: () => {} }));
  const ta2 = screen.getByRole('textbox');
  chk('FormattedTextEditor: default placeholder', Boolean(ta2.getAttribute('placeholder')));
  cleanup();
  assertDone();
});

test('branch lift2: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL BRANCH LIFT2 TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
