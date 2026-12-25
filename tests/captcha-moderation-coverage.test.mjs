import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example';
delete process.env.ADMIN_IDS;
delete process.env.ADMIN_PASSWORD;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { sanitizeSettings } = await import(lib('settings.js'));
const { createCaptcha } = await import(lib('captcha/create.js'));
const { restoreAfterCaptchaSendFailure } = await import(lib('captcha/restore-retry.js'));
const { handleNewMember } = await import(lib('bot/join.js'));
const { applyViolation } = await import(lib('moderation/apply-violation.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const calls = [];
const restrictCounts = new Map();
const sendFailChats = new Set(['-9611', '-9612', '-9621', '-9623']);
const banFailChats = new Set(['-9705']);
const deleteFailChats = new Set(['-9701']);
const mockApi = {
  sendMessage: async (chatId, text, options) => {
    calls.push(['sendMessage', chatId, text, options]);
    if (sendFailChats.has(String(chatId))) throw new Error('send failed');
    return { message_id: 555 };
  },
  restrictChatMember: async (chatId, userId, permissions, options) => {
    calls.push(['restrictChatMember', chatId, userId, options]);
    const key = String(chatId);
    const n = (restrictCounts.get(key) || 0) + 1;
    restrictCounts.set(key, n);
    if (key === '-9612' && n > 1) throw new Error('restore denied');
    return true;
  },
  deleteMessage: async (chatId, messageId) => {
    calls.push(['deleteMessage', chatId, messageId]);
    if (deleteFailChats.has(String(chatId))) throw new Error('delete denied');
    return true;
  },
  banChatMember: async (chatId, userId) => {
    calls.push(['banChatMember', chatId, userId]);
    if (banFailChats.has(String(chatId))) throw new Error('ban denied');
    return true;
  },
  unbanChatMember: async () => true,
  getChat: async () => ({ permissions: { can_send_messages: true } }),
  getChatMember: async (chatId, userId) => {
    if (String(chatId) === '-9601') throw new Error('network down');
    if (Number(userId) === 111) return { status: 'administrator', custom_title: '' };
    return { status: 'member', custom_title: '' };
  },
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

test('createCaptcha branches: skipped reasons, existing, restrict fail, send failures and emoji mode', async () => {
  const prevWarn = console.warn;
  const prevError = console.error;
  const logs = [];
  console.warn = (...args) => logs.push(args.join(' '));
  console.error = (...args) => logs.push(args.join(' '));
  const base = sanitizeSettings({ enabled: true });
  try {
    let res = await createCaptcha({ api: mockApi, chatId: -9600, user: { id: 9001 }, settings: { ...base, captcha: { ...base.captcha, enabled: false } } });
    check('createCaptcha: disabled -> skipped', res.ok === false && res.skipped === 'disabled', JSON.stringify(res));

    res = await createCaptcha({ api: mockApi, chatId: -9600, user: { id: 9001, is_bot: true }, settings: base });
    check('createCaptcha: bot -> skipped', res.ok === false && res.skipped === 'bot', JSON.stringify(res));

    process.env.ADMIN_IDS = '111';
    res = await createCaptcha({ api: mockApi, chatId: -9600, user: { id: 111 }, settings: base });
    delete process.env.ADMIN_IDS;
    check('createCaptcha: admin -> skipped', res.ok === false && res.skipped === 'admin', JSON.stringify(res));

    await store.kvDel('member:-9601:9002');
    res = await createCaptcha({ api: mockApi, chatId: -9601, user: { id: 9002 }, settings: base });
    check('createCaptcha: unknown admin status -> skipped', res.ok === false && res.skipped === 'unknown', JSON.stringify(res));

    await store.setJSON('captchas:-9602', { 9003: { exp: Date.now() + 60000, mode: 'button', opts: ['ok'], ans: 0, createdAt: 1 } });
    res = await createCaptcha({ api: mockApi, chatId: -9602, user: { id: 9003 }, settings: base });
    check('createCaptcha: active captcha -> existing', res.ok === true && res.existing === true, JSON.stringify(res));

    const restrictBefore = restrictCounts.get('-9603') || 0;
    restrictCounts.set('-9603', 0);
    res = await createCaptcha({
      api: { ...mockApi, restrictChatMember: async () => { throw new Error('restrict denied'); } },
      chatId: -9603, user: { id: 9004 }, settings: base,
    });
    check('createCaptcha: restrict failure returns error', res.ok === false && /restrict denied/.test(res.error || ''), JSON.stringify(res));

    // sendMessage падает, restore проходит успешно: запись restoreOnly не нужна.
    await store.kvDel('captchas:-9611');
    restrictCounts.set('-9611', 0);
    res = await createCaptcha({ api: mockApi, chatId: -9611, user: { id: 9005, first_name: 'A' }, settings: base });
    const mapOk = await store.getJSON('captchas:-9611', {});
    check('createCaptcha: send failure restores permissions and clears map', res.ok === false && !mapOk['9005'], JSON.stringify({ res, mapOk }));

    // sendMessage падает и restore падает: сохраняется restoreOnly-запись.
    await store.kvDel('captchas:-9612');
    restrictCounts.set('-9612', 0);
    res = await createCaptcha({ api: mockApi, chatId: -9612, user: { id: 9006, first_name: 'B' }, settings: base });
    const mapFail = await store.getJSON('captchas:-9612', {});
    check(
      'createCaptcha: send + restore failure saves restoreOnly entry',
      res.ok === false && mapFail['9006']?.restoreOnly === true && logs.some((x) => x.includes('restore after send failure failed')),
      JSON.stringify({ res, mapFail, logs })
    );

    // Emoji mode + успешное сохранение messageId.
    const emojiSettings = sanitizeSettings({ enabled: true, captcha: { enabled: true, mode: 'emoji' } });
    restrictCounts.set('-9613', 0);
    calls.length = 0;
    res = await createCaptcha({ api: mockApi, chatId: -9613, user: { id: 9007, first_name: 'C' }, settings: emojiSettings });
    const mapEmoji = await store.getJSON('captchas:-9613', {});
    check(
      'createCaptcha: emoji mode succeeds and stores messageId',
      res.ok === true && res.messageId === 555 && mapEmoji['9007']?.mode === 'emoji' &&
        calls.some((c) => c[0] === 'sendMessage' && c[1] === -9613),
      JSON.stringify({ res, mapEmoji })
    );

    // Button mode + успех (messageId обновляется в уже сохранённой записи).
    restrictCounts.set('-9614', 0);
    res = await createCaptcha({ api: mockApi, chatId: -9614, user: { id: 9008, first_name: 'D' }, settings: base });
    const mapButton = await store.getJSON('captchas:-9614', {});
    check('createCaptcha: button mode stores messageId', res.ok === true && mapButton['9008']?.messageId === 555, JSON.stringify({ res, mapButton }));

    // Прямой вызов restore-retry при падении restorePermissions.
    const mapDir = {};
    calls.length = 0;
    const r = await restoreAfterCaptchaSendFailure({
      api: { ...mockApi, getChat: async () => { throw new Error('chat fail'); }, restrictChatMember: async () => { throw new Error('restore fail'); } },
      chatId: -9615, userId: 9010, rec: { exp: 1, mode: 'button', opts: ['ok'], ans: 0, messageId: 0, name: 'E', createdAt: 2 },
      key: '9010', sendError: 'send fail',
    });
    check('restoreAfterCaptchaSendFailure: returned error object', r.ok === false && /restore fail/.test(r.error || ''), JSON.stringify(r));
    void mapDir; void restrictBefore;
  } finally {
    console.warn = prevWarn;
    console.error = prevError;
  }
});

test('handleNewMember branches: invalid input, disabled features, spamDb miss, welcome failure, captcha/sandbox fallback, duplicate', async () => {
  const prevWarn = console.warn;
  const logs = [];
  console.warn = (...args) => logs.push(args.join(' '));
  try {
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: -9620, type: 'private' }, user: { id: 1 } });
    await handleNewMember({ api: mockApi, chat: { id: -9620, type: 'supergroup' }, user: { id: 1, is_bot: true } });
    await handleNewMember({ api: mockApi, chat: null, user: { id: 1 } });
    check('join: invalid inputs are ignored', calls.length === 0 && !(await chatdata.getChatInfo(-9620)), JSON.stringify(calls));

    // Все фильтры выключены — только сохраняем чат, без сообщений.
    const chatIdle = -9621;
    await chatdata.saveSettings(chatIdle, sanitizeSettings({
      enabled: true, welcome: { enabled: false }, captcha: { enabled: false },
      sandbox: { enabled: false }, spamDb: { enabled: false },
    }));
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: chatIdle, type: 'group', title: 'Idle' }, user: { id: 20, first_name: 'Idle' } });
    check('join: enabled chat without features saves chat only', Boolean(await chatdata.getChatInfo(chatIdle)) && calls.length === 0, JSON.stringify(calls));

    // spamDb onJoin без провайдеров -> hit:false, идём дальше; welcome падает -> warn.
    const chatSpam = -9622;
    await chatdata.saveSettings(chatSpam, sanitizeSettings({
      enabled: true, welcome: { enabled: true, text: 'Hi {name}' }, captcha: { enabled: false },
      sandbox: { enabled: false }, spamDb: { enabled: true, onJoin: true, cas: false, lols: false },
    }));
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: chatSpam, type: 'group', title: 'SpamMiss' }, user: { id: 21, first_name: 'S' } });
    check('join: spamDb miss continues to welcome', calls.some((c) => c[0] === 'sendMessage' && c[1] === chatSpam), JSON.stringify(calls));

    // captcha + sandbox: отправка капчи падает -> создаётся trust-запись песочницы.
    const chatSand = -9623;
    await chatdata.saveSettings(chatSand, sanitizeSettings({
      enabled: true, welcome: { enabled: false }, captcha: { enabled: true },
      sandbox: { enabled: true, messagesToTrust: 2 }, spamDb: { enabled: false },
    }));
    await store.kvDel(`member:${chatSand}:22`);
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: chatSand, type: 'group', title: 'Sand' }, user: { id: 22, first_name: 'Sand' } });
    const trust = await store.getJSON(`trust:${chatSand}:22`, null);
    check('join: captcha send failure starts sandbox trust', Boolean(trust) && trust.trusted === false, JSON.stringify({ trust, calls }));

    // captcha выключена, sandbox включена -> ветка else-if startTrustForNewMember.
    const chatSand2 = -9624;
    await chatdata.saveSettings(chatSand2, sanitizeSettings({
      enabled: true, welcome: { enabled: false }, captcha: { enabled: false },
      sandbox: { enabled: true, messagesToTrust: 2 }, spamDb: { enabled: false },
    }));
    await store.kvDel(`member:${chatSand2}:23`);
    await handleNewMember({ api: mockApi, chat: { id: chatSand2, type: 'group', title: 'Sand2' }, user: { id: 23, first_name: 'Sand2' } });
    check('join: sandbox without captcha creates trust', Boolean(await store.getJSON(`trust:${chatSand2}:23`, null)));

    // Повторный join того же пользователя (kvSetNX join уже установлен) -> ранний выход.
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: chatSand2, type: 'group', title: 'Sand2' }, user: { id: 23, first_name: 'Sand2' } });
    check('join: duplicate join event is ignored', calls.length === 0, JSON.stringify(calls));

    // welcome успешен: sendMessage вызывается (покрывает успешную ветку welcome + captcha ok при join).
    const chatOk = -9625;
    await chatdata.saveSettings(chatOk, sanitizeSettings({
      enabled: true, welcome: { enabled: true, text: 'Hi {name}' }, captcha: { enabled: false },
      sandbox: { enabled: false }, spamDb: { enabled: false },
    }));
    calls.length = 0;
    await handleNewMember({ api: mockApi, chat: { id: chatOk, type: 'group', title: 'Ok' }, user: { id: 24, first_name: 'Ok' } });
    check('join: welcome sent on success', calls.some((c) => c[0] === 'sendMessage' && c[1] === chatOk), JSON.stringify(calls));
  } finally {
    console.warn = prevWarn;
  }
});

test('applyViolation branches: delete success/fail, warn+punish, mute/ban success/fail, fallback delete', async () => {
  const base = sanitizeSettings({ enabled: true, deleteSpam: true });
  const user = { id: 300, first_name: 'User' };
  const chat = { title: 'Mod Chat' };

  // deleteSpam + deleteMessage fail + action delete.
  calls.length = 0;
  let res = await applyViolation({
    api: mockApi, chatId: -9701, chat, settings: base, message: { message_id: 1 }, user,
    violation: { filter: 'links', reason: 'bad link' },
  });
  check(
    'applyViolation: delete failure logs error, delete action',
    res.action === 'delete' && /delete denied/.test(res.error || '') && calls.some((c) => c[0] === 'deleteMessage'),
    JSON.stringify(res)
  );

  // deleteSpam + success + delete action.
  calls.length = 0;
  res = await applyViolation({
    api: mockApi, chatId: -9702, chat, settings: base, message: { message_id: 2 }, user,
    violation: { filter: 'links', reason: 'bad link' },
  });
  check('applyViolation: delete success no error', res.action === 'delete' && res.error === '' && calls.some((c) => c[0] === 'deleteMessage'), JSON.stringify(res));

  // action warn: лимит 1 + mute -> warn_max, minutes из warnings, notice.
  const warnSettings = sanitizeSettings({ enabled: true, deleteSpam: false, warnings: { max: 1, action: 'mute', muteMinutes: 7, expireDays: 14 } });
  warnSettings.links.action = 'warn';
  calls.length = 0;
  res = await applyViolation({
    api: mockApi, chatId: -9703, chat, settings: warnSettings, message: null, user,
    violation: { filter: 'links', reason: 'warn reason' },
  });
  const logWarn = (await chatdata.getLogs(-9703))[0];
  check(
    'applyViolation: warn reaches limit -> warn(mute) with minutes',
    res.action === 'warn(mute)' && res.warnResult?.punished === true && res.warnResult?.muteMinutes === 7 &&
      logWarn?.type === 'warn_max' && logWarn?.minutes === 7 && calls.some((c) => c[0] === 'restrictChatMember'),
    JSON.stringify({ res, logWarn })
  );

  // action mute (не warn): наказание успешно, notice отправляется.
  const muteSettings = sanitizeSettings({ enabled: true, deleteSpam: false });
  muteSettings.links.action = 'mute';
  muteSettings.links.muteMinutes = 12;
  calls.length = 0;
  res = await applyViolation({
    api: mockApi, chatId: -9704, chat, settings: muteSettings, message: null, user,
    violation: { filter: 'links', reason: 'mute reason' },
  });
  check(
    'applyViolation: mute success sends notice and logs minutes',
    res.action === 'mute' && res.error === '' && calls.some((c) => c[0] === 'restrictChatMember') &&
      calls.some((c) => c[0] === 'sendMessage' && c[1] === -9704),
    JSON.stringify({ res, calls })
  );

  // action ban + banChatMember падает: error заполняется, notice не отправляется.
  const banSettings = sanitizeSettings({ enabled: true, deleteSpam: false });
  banSettings.links.action = 'ban';
  calls.length = 0;
  res = await applyViolation({
    api: mockApi, chatId: -9705, chat, settings: banSettings, message: null, user,
    violation: { filter: 'links', reason: 'ban reason' },
  });
  check(
    'applyViolation: ban failure records error without notice',
    res.action === 'ban' && /ban denied/.test(res.error || '') && !calls.some((c) => c[0] === 'sendMessage'),
    JSON.stringify({ res, calls })
  );
});

test('captcha moderation coverage: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL CAPTCHA/MODERATION COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
