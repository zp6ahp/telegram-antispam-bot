import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example.vercel.app';
process.env.SETUP_SECRET = 'setup_12345678';
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { makeSession, serializeSessionCookie } = await import(lib('auth.js'));
const chatRoute = await import(pathToFileURL(path.resolve(ROOT_DIR, 'app/api/admin/chats/[chatId]/route.js')).href);
const cronRoute = await import(pathToFileURL(path.resolve(ROOT_DIR, 'app/api/cron/route.js')).href);

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const mockApi = {
  getChatMember: async () => ({ status: 'member', custom_title: '' }),
  sendMessage: async () => ({ message_id: 1 }),
  deleteMessage: async () => true,
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

test('chat route error paths and cron route', async () => {
  const chatId = -9800;
  await chatdata.saveChatInfo({ id: chatId, title: 'Route Chat', type: 'supergroup' }, { active: true });
  await chatdata.saveSettings(chatId, { enabled: true });
  const params = (id) => ({ params: Promise.resolve({ chatId: String(id) }) });

  // --- GET ---
  let res = await chatRoute.GET(new Request('https://example.test/api/admin/chats/-9800'), params(chatId));
  check('route GET: unauthenticated -> 401', res.status === 401 && (await res.json()).error === 'Не авторизован.', `status=${res.status}`);

  process.env.ADMIN_IDS = '123456';
  const globalCookie = serializeSessionCookie(makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 })).split(';')[0];
  const req = (url, options = {}) => new Request(url, { ...options, headers: { cookie: globalCookie, 'content-type': 'application/json', ...(options.headers || {}) } });

  res = await chatRoute.GET(req('https://example.test/api/admin/chats/bad'), params('bad'));
  check('route GET: invalid id -> 400', res.status === 400 && /Некорректный ID/.test((await res.json()).error), `status=${res.status}`);

  res = await chatRoute.GET(req('https://example.test/api/admin/chats/-98999'), params(-98999));
  check('route GET: missing chat -> 404', res.status === 404 && (await res.json()).error === 'Чат не найден.', `status=${res.status}`);

  res = await chatRoute.GET(req(`https://example.test/api/admin/chats/${chatId}`), params(chatId));
  const getBody = await res.json();
  check('route GET: existing chat returns data', res.status === 200 && getBody.ok === true && getBody.chat.info.id === chatId && getBody.chat.settings.enabled === true, JSON.stringify(getBody).slice(0, 200));

  // не-глобальный пользователь: forbidden и unknown
  if (process.env.ADMIN_IDS === '123456') delete process.env.ADMIN_IDS;
  const memberCookie = serializeSessionCookie(makeSession({ uid: 456, name: 'Member', via: 'telegram', authVersion: 1 })).split(';')[0];
  const memberReq = (url, options = {}) => new Request(url, { ...options, headers: { cookie: memberCookie, 'content-type': 'application/json', ...(options.headers || {}) } });
  const origGetMember = mockApi.getChatMember;
  await store.kvDel(`member:${chatId}:456`);
  mockApi.getChatMember = async () => ({ status: 'member', custom_title: '' });
  res = await chatRoute.GET(memberReq(`https://example.test/api/admin/chats/${chatId}`), params(chatId));
  check('route GET: forbidden -> 403', res.status === 403 && /Нет доступа/.test((await res.json()).error), `status=${res.status}`);

  await store.kvDel(`member:${chatId}:456`);
  mockApi.getChatMember = async () => { throw new Error('telegram down'); };
  res = await chatRoute.GET(memberReq(`https://example.test/api/admin/chats/${chatId}`), params(chatId));
  const unknownBody = await res.json();
  check('route GET: unknown access -> 503 ACCESS_UNKNOWN', res.status === 503 && unknownBody.code === 'ACCESS_UNKNOWN' && /Не удалось проверить права/.test(unknownBody.error), JSON.stringify(unknownBody));
  mockApi.getChatMember = origGetMember;

  // --- PUT (глобальный админ) ---
  process.env.ADMIN_IDS = '123456';
  res = await chatRoute.PUT(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'PUT', body: 'not-json' }), params(chatId));
  check('route PUT: invalid JSON -> 400', res.status === 400 && /Ожидается JSON/.test((await res.json()).error), `status=${res.status}`);

  res = await chatRoute.PUT(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'PUT', body: JSON.stringify({ settings: { enabled: false, silentMode: true } }) }), params(chatId));
  const putBody = await res.json();
  check('route PUT: valid settings saved', res.status === 200 && putBody.ok === true && putBody.settings.enabled === false && putBody.settings.silentMode === true, JSON.stringify(putBody));

  res = await chatRoute.PUT(req('https://example.test/api/admin/chats/-98999', { method: 'PUT', body: JSON.stringify({ settings: {} }) }), params(-98999));
  check('route PUT: missing chat -> 404', res.status === 404 && (await res.json()).error === 'Чат не найден.', `status=${res.status}`);

  // --- DELETE ---
  res = await chatRoute.DELETE(new Request('https://example.test/api/admin/chats/-9800', { method: 'DELETE' }), params(chatId));
  check('route DELETE: unauthenticated -> 401', res.status === 401, `status=${res.status}`);

  delete process.env.ADMIN_IDS;
  res = await chatRoute.DELETE(memberReq(`https://example.test/api/admin/chats/${chatId}`, { method: 'DELETE' }), params(chatId));
  check('route DELETE: non-global -> 403', res.status === 403 && /только администраторы бота/.test((await res.json()).error), `status=${res.status}`);

  process.env.ADMIN_IDS = '123456';
  res = await chatRoute.DELETE(req('https://example.test/api/admin/chats/bad', { method: 'DELETE' }), params('bad'));
  check('route DELETE: invalid id -> 400', res.status === 400, `status=${res.status}`);

  res = await chatRoute.DELETE(req('https://example.test/api/admin/chats/-98999', { method: 'DELETE' }), params(-98999));
  check('route DELETE: missing chat -> 404', res.status === 404, `status=${res.status}`);

  res = await chatRoute.DELETE(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'DELETE' }), params(chatId));
  const delBody = await res.json();
  check('route DELETE: existing chat removed', res.status === 200 && delBody.ok === true && delBody.removed === chatId && (await chatdata.getChatInfo(chatId)) === null, JSON.stringify(delBody));
  delete process.env.ADMIN_IDS;

  // --- /api/cron route ---
  let cronRes = await cronRoute.GET(new Request('https://example.test/api/cron'));
  check('route cron: forbidden without secret -> 403', cronRes.status === 403 && (await cronRes.json()).error === 'forbidden', `status=${cronRes.status}`);

  const origFetch = globalThis.fetch;
  try {
    // Пустой список чатов -> успешный ответ с no-store (getConfig читает память)
    await store.setMembers;
    cronRes = await cronRoute.GET(new Request('https://example.test/api/cron?secret=setup_12345678'));
    const cronBody = await cronRes.json();
    check('route cron: authorized returns summary with no-store', cronRes.status === 200 && cronBody.ok === true && Array.isArray(cronBody.details) && cronRes.headers.get('cache-control') === 'no-store', JSON.stringify({ status: cronRes.status, body: cronBody, headers: [...cronRes.headers.entries()] }));
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL API ROUTE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
