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
const adsHandlers = await import(lib('ads/api-handlers.js'));
const { t } = await import(lib('i18n/index.js'));
const systemHandlers = await import(pathToFileURL(path.resolve(ROOT_DIR, 'app/api/admin/system/handlers.js')).href);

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
  let body = await res.json();
  check('route GET: unauthenticated -> 401', res.status === 401 && body.code === 'api.unauthorized' && body.error === 'Не авторизован.', `status=${res.status}`);

  process.env.ADMIN_IDS = '123456';
  const globalCookie = serializeSessionCookie(makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 })).split(';')[0];
  const req = (url, options = {}) => new Request(url, { ...options, headers: { cookie: globalCookie, 'content-type': 'application/json', ...(options.headers || {}) } });

  res = await chatRoute.GET(req('https://example.test/api/admin/chats/bad'), params('bad'));
  body = await res.json();
  check('route GET: invalid id -> 400', res.status === 400 && body.code === 'api.invalidChatId' && /Некорректный ID/.test(body.error), `status=${res.status}`);

  res = await chatRoute.GET(req('https://example.test/api/admin/chats/-98999'), params(-98999));
  body = await res.json();
  check('route GET: missing chat -> 404', res.status === 404 && body.code === 'api.chatNotFound' && body.error === 'Чат не найден.', `status=${res.status}`);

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
  body = await res.json();
  check('route GET: forbidden -> 403', res.status === 403 && body.code === 'api.chatAccessDenied' && /Нет доступа/.test(body.error), `status=${res.status}`);

  await store.kvDel(`member:${chatId}:456`);
  mockApi.getChatMember = async () => { throw new Error('telegram down'); };
  res = await chatRoute.GET(memberReq(`https://example.test/api/admin/chats/${chatId}`), params(chatId));
  const unknownBody = await res.json();
  check('route GET: unknown access -> 503 ACCESS_UNKNOWN', res.status === 503 && unknownBody.code === 'ACCESS_UNKNOWN' && /Не удалось проверить права/.test(unknownBody.error), JSON.stringify(unknownBody));
  mockApi.getChatMember = origGetMember;

  // --- PUT (глобальный админ) ---
  process.env.ADMIN_IDS = '123456';
  res = await chatRoute.PUT(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'PUT', body: 'not-json' }), params(chatId));
  body = await res.json();
  check('route PUT: invalid JSON -> 400', res.status === 400 && body.code === 'api.expectedSettingsJson' && /Ожидается JSON/.test(body.error), `status=${res.status}`);

  res = await chatRoute.PUT(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'PUT', body: JSON.stringify({ settings: { enabled: false, silentMode: true } }) }), params(chatId));
  const putBody = await res.json();
  check('route PUT: valid settings saved', res.status === 200 && putBody.ok === true && putBody.settings.enabled === false && putBody.settings.silentMode === true, JSON.stringify(putBody));

  res = await chatRoute.PUT(req('https://example.test/api/admin/chats/-98999', { method: 'PUT', body: JSON.stringify({ settings: {} }) }), params(-98999));
  body = await res.json();
  check('route PUT: missing chat -> 404', res.status === 404 && body.code === 'api.chatNotFound' && body.error === 'Чат не найден.', `status=${res.status}`);

  // --- DELETE ---
  res = await chatRoute.DELETE(new Request('https://example.test/api/admin/chats/-9800', { method: 'DELETE' }), params(chatId));
  body = await res.json();
  check('route DELETE: unauthenticated -> 401', res.status === 401 && body.code === 'api.unauthorized', `status=${res.status}`);

  delete process.env.ADMIN_IDS;
  res = await chatRoute.DELETE(memberReq(`https://example.test/api/admin/chats/${chatId}`, { method: 'DELETE' }), params(chatId));
  body = await res.json();
  check('route DELETE: non-global -> 403', res.status === 403 && body.code === 'api.deleteChatForbidden' && /только администраторы бота/.test(body.error), `status=${res.status}`);

  process.env.ADMIN_IDS = '123456';
  res = await chatRoute.DELETE(req('https://example.test/api/admin/chats/bad', { method: 'DELETE' }), params('bad'));
  body = await res.json();
  check('route DELETE: invalid id -> 400', res.status === 400 && body.code === 'api.invalidChatId', `status=${res.status}`);

  res = await chatRoute.DELETE(req('https://example.test/api/admin/chats/-98999', { method: 'DELETE' }), params(-98999));
  body = await res.json();
  check('route DELETE: missing chat -> 404', res.status === 404 && body.code === 'api.chatNotFound', `status=${res.status}`);

  res = await chatRoute.DELETE(req(`https://example.test/api/admin/chats/${chatId}`, { method: 'DELETE' }), params(chatId));
  const delBody = await res.json();
  check('route DELETE: existing chat removed', res.status === 200 && delBody.ok === true && delBody.removed === chatId && (await chatdata.getChatInfo(chatId)) === null, JSON.stringify(delBody));
  delete process.env.ADMIN_IDS;

  // --- /api/cron route ---
  let cronRes = await cronRoute.POST(new Request('https://example.test/api/cron', { method: 'POST' }));
  const cronForbidden = await cronRes.json();
  check('route cron: forbidden without secret -> 403', cronRes.status === 403 && cronForbidden.code === 'api.forbidden' && cronForbidden.error === t('ru', 'api.forbidden'), `status=${cronRes.status}`);

  const origFetch = globalThis.fetch;
  try {
    // Пустой список чатов -> успешный ответ с no-store (getConfig читает память)
    await store.setMembers;
    cronRes = await cronRoute.POST(new Request('https://example.test/api/cron', { method: 'POST', headers: { authorization: 'Bearer setup_12345678' } }));
    const cronBody = await cronRes.json();
    check('route cron: authorized returns summary with no-store', cronRes.status === 200 && cronBody.ok === true && Array.isArray(cronBody.details) && cronRes.headers.get('cache-control') === 'no-store', JSON.stringify({ status: cronRes.status, body: cronBody, headers: [...cronRes.headers.entries()] }));
  } finally {
    globalThis.fetch = origFetch;
  }

  // --- handlers: /api/admin/ads ---
  {
    const adsChatId = -9810;
    await chatdata.saveChatInfo({ id: adsChatId, title: 'Ads Chat', type: 'supergroup' }, { active: true });
    process.env.ADMIN_IDS = '123456';
    const globalCookie2 = serializeSessionCookie(makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 })).split(';')[0];
    const req2 = (url, options = {}) => new Request(url, { ...options, headers: { cookie: globalCookie2, 'content-type': 'application/json', ...(options.headers || {}) } });

    let r = await adsHandlers.handleAdsGet(new Request('https://example.test/api/admin/ads'));
    let adsBody = await r.json();
    check('ads handler GET: unauthenticated -> 401', r.status === 401 && adsBody.code === 'api.unauthorized', `status=${r.status}`);

    r = await adsHandlers.handleAdsGet(req2('https://example.test/api/admin/ads'));
    adsBody = await r.json();
    check('ads handler GET: missing chatId -> 400', r.status === 400 && adsBody.code === 'api.chatIdRequired' && /Не указан chatId/.test(adsBody.error), `status=${r.status}`);

    r = await adsHandlers.handleAdsGet(req2('https://example.test/api/admin/ads?chatId=-98999'));
    adsBody = await r.json();
    check('ads handler GET: unknown chat -> 404', r.status === 404 && adsBody.code === 'api.chatNotFound', `status=${r.status}`);

    r = await adsHandlers.handleAdsGet(req2(`https://example.test/api/admin/ads?chatId=${adsChatId}`));
    const adsListBody = await r.json();
    check('ads handler GET: existing chat returns list', r.status === 200 && adsListBody.ok === true && Array.isArray(adsListBody.ads) && adsListBody.chat.id === adsChatId, JSON.stringify(adsListBody));

    r = await adsHandlers.handleAdsPost(req2('https://example.test/api/admin/ads', { method: 'POST', body: 'not-json' }));
    adsBody = await r.json();
    check('ads handler POST: invalid JSON -> 400', r.status === 400 && adsBody.code === 'api.expectedJson', `status=${r.status}`);

    r = await adsHandlers.handleAdsPost(req2('https://example.test/api/admin/ads', { method: 'POST', body: JSON.stringify({ text: 'hi' }) }));
    adsBody = await r.json();
    check('ads handler POST: missing chatId -> 400', r.status === 400 && adsBody.code === 'api.chatIdRequired', `status=${r.status}`);

    r = await adsHandlers.handleAdsPost(req2('https://example.test/api/admin/ads', { method: 'POST', body: JSON.stringify({ chatId: -98999, text: 'hi' }) }));
    adsBody = await r.json();
    check('ads handler POST: unknown chat -> 404', r.status === 404 && adsBody.code === 'api.chatNotFound', `status=${r.status}`);

    r = await adsHandlers.handleAdsPost(req2('https://example.test/api/admin/ads', { method: 'POST', body: JSON.stringify({ chatId: adsChatId, text: '' }) }));
    adsBody = await r.json();
    check('ads handler POST: validation error -> 400', r.status === 400 && adsBody.code === 'api.ads.validationFailed' && Array.isArray(adsBody.errors) && adsBody.errors.includes('api.ads.textRequired'), JSON.stringify(adsBody));

    const adFields = { chatId: adsChatId, name: 'Handler Ad', text: 'Hello', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } };
    r = await adsHandlers.handleAdsPost(req2('https://example.test/api/admin/ads', { method: 'POST', body: JSON.stringify(adFields) }));
    const createdBody = await r.json();
    const createdId = createdBody.ad?.id;
    check('ads handler POST: creates ad', r.status === 200 && createdBody.ok === true && Boolean(createdId), JSON.stringify(createdBody));

    r = await adsHandlers.handleAdsPut(req2('https://example.test/api/admin/ads', { method: 'PUT', body: JSON.stringify({ chatId: adsChatId, text: 'x' }) }));
    adsBody = await r.json();
    check('ads handler PUT: missing id -> 400', r.status === 400 && adsBody.code === 'api.chatOrPostIdRequired', `status=${r.status}`);

    r = await adsHandlers.handleAdsPut(req2('https://example.test/api/admin/ads', { method: 'PUT', body: JSON.stringify({ chatId: adsChatId, id: 'nope', text: 'Updated', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }) }));
    adsBody = await r.json();
    check('ads handler PUT: missing ad -> 404', r.status === 404 && adsBody.code === 'api.postNotFound', `status=${r.status}`);

    r = await adsHandlers.handleAdsPut(req2('https://example.test/api/admin/ads', { method: 'PUT', body: JSON.stringify({ chatId: adsChatId, id: createdId, name: 'Updated', text: 'Updated', schedule: { type: 'daily', time: '13:00', timezone: 'UTC' } }) }));
    const updatedBody = await r.json();
    check('ads handler PUT: updates ad', r.status === 200 && updatedBody.ok === true && updatedBody.ad.text === 'Updated', JSON.stringify(updatedBody));

    r = await adsHandlers.handleAdsDelete(req2('https://example.test/api/admin/ads'));
    adsBody = await r.json();
    check('ads handler DELETE: missing params -> 400', r.status === 400 && adsBody.code === 'api.chatOrPostIdRequired', `status=${r.status}`);

    r = await adsHandlers.handleAdsDelete(req2(`https://example.test/api/admin/ads?chatId=${adsChatId}&id=nope`));
    adsBody = await r.json();
    check('ads handler DELETE: missing ad -> 404', r.status === 404 && adsBody.code === 'api.postNotFound', `status=${r.status}`);

    r = await adsHandlers.handleAdsDelete(req2(`https://example.test/api/admin/ads?chatId=${adsChatId}&id=${encodeURIComponent(createdId)}`));
    const deletedBody = await r.json();
    check('ads handler DELETE: removes ad', r.status === 200 && deletedBody.ok === true && deletedBody.removed === createdId, JSON.stringify(deletedBody));
  }

  // --- handlers: /api/admin/system ---
  {
    process.env.ADMIN_IDS = '123456';
    const globalCookie3 = serializeSessionCookie(makeSession({ uid: 123456, name: 'Admin', via: 'telegram', authVersion: 1 })).split(';')[0];
    const req3 = (url, options = {}) => new Request(url, { ...options, headers: { cookie: globalCookie3, 'content-type': 'application/json', ...(options.headers || {}) } });
    const prevFetch = globalThis.fetch;
    try {
      globalThis.fetch = async (url) => {
        if (String(url).includes('/getWebhookInfo')) {
          return { ok: true, status: 200, json: async () => ({ ok: true, result: { url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0, allowed_updates: ['message'] } }) };
        }
        throw new Error('unexpected fetch ' + url);
      };
      let r = await systemHandlers.handleSystemGet(new Request('https://example.test/api/admin/system'));
      let sysBody = await r.json();
      check('system handler GET: unauthenticated -> 401', r.status === 401 && sysBody.code === 'api.unauthorized', `status=${r.status}`);

      r = await systemHandlers.handleSystemGet(req3('https://example.test/api/admin/system'));
      const sysGet = await r.json();
      check('system handler GET: returns public system info', r.status === 200 && sysGet.ok === true && sysGet.system?.webhook && sysGet.system?.cron !== undefined, JSON.stringify(sysGet).slice(0, 200));

      r = await systemHandlers.handleSystemPut(req3('https://example.test/api/admin/system', { method: 'PUT', body: 'not-json' }));
      sysBody = await r.json();
      check('system handler PUT: invalid JSON -> 400', r.status === 400 && sysBody.code === 'api.expectedJson', `status=${r.status}`);

      r = await systemHandlers.handleSystemPut(req3('https://example.test/api/admin/system', { method: 'PUT', body: JSON.stringify({ appUrl: 'ftp://bad' }) }));
      sysBody = await r.json();
      check('system handler PUT: invalid appUrl -> 400', r.status === 400 && sysBody.code === 'api.system.invalidAppUrl', `status=${r.status}`);

      await store.kvDel('app:config');
      r = await systemHandlers.handleSystemPut(req3('https://example.test/api/admin/system', { method: 'PUT', body: JSON.stringify({ appUrl: 'https://new.example', skipWebhook: true }) }));
      const sysPut = await r.json();
      check('system handler PUT: saves settings', r.status === 200 && sysPut.ok === true && sysPut.system?.appUrl === 'https://new.example', JSON.stringify(sysPut).slice(0, 250));

      r = await systemHandlers.handleSystemPut(req3('https://example.test/api/admin/system', { method: 'PUT', body: JSON.stringify({ newPassword: 'password123', skipWebhook: true }) }));
      const sysPwd = await r.json();
      check('system handler PUT: password change issues fresh cookie', r.status === 200 && sysPwd.passwordChanged === true && /asb_session=/.test(r.headers.get('set-cookie') || ''), JSON.stringify({ status: r.status, pwd: sysPwd.passwordChanged, cookie: r.headers.get('set-cookie') }));
      await store.kvDel('app:config');
    } finally {
      globalThis.fetch = prevFetch;
      await store.kvDel('app:config');
      delete process.env.ADMIN_IDS;
    }
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL API ROUTE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
