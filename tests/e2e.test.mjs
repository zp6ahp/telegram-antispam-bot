import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('new e2e suite', async () => {
  process.env.BOT_TOKEN = '123:test';
  process.env.CAS_API_KEY = 'cas-key-123456';
  process.env.APP_URL = 'https://asb.example.vercel.app';

  const ROOT = ROOT_DIR;
  const apiCalls = [];
  const netCalls = [];
  let nextMsgId = 2000;
  const lolsBanned = new Map();
  const casBanned = new Map();
  const bios = new Map();

  function jsonResponse(obj, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => obj };
  }

  async function mockFetch(url, init) {
    const u = String(url);
    if (u.startsWith('https://api.telegram.org/bot123:test/')) {
      const method = u.split('/').pop().split('?')[0];
      let payload = {};
      try { payload = init?.body ? JSON.parse(init.body) : {}; } catch { payload = {}; }
      apiCalls.push({ method, payload });
      if (method === 'getMe') return jsonResponse({ ok: true, result: { id: 999, is_bot: true, first_name: 'AntiSpam', username: 'asb_test_bot', can_join_groups: true, can_read_all_group_messages: true, supports_inline_queries: false } });
      if (method === 'sendMessage') { nextMsgId += 1; return jsonResponse({ ok: true, result: { message_id: nextMsgId, chat: { id: Number(payload.chat_id), type: Number(payload.chat_id) < 0 ? 'supergroup' : 'private' }, date: 1, text: payload.text } }); }
      if (method === 'getChatMember') { const uid = Number(payload.user_id); return jsonResponse({ ok: true, result: { status: uid === 1 ? 'administrator' : 'member', user: { id: uid, is_bot: false, first_name: 'U' } } }); }
      if (method === 'getChat') {
        const id = Number(payload.chat_id);
        if (id > 0) return jsonResponse({ ok: true, result: { id, type: 'private', bio: bios.get(id) || '' } });
        return jsonResponse({ ok: true, result: { id, type: 'supergroup', title: 'Тестовый чат', permissions: { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true, can_add_web_page_previews: true, can_change_info: false, can_invite_users: false, can_pin_messages: false, can_manage_topics: false } } });
      }
      return jsonResponse({ ok: true, result: true });
    }
    if (u.startsWith('https://api.lols.bot/account')) {
      netCalls.push(['lols', u]);
      const id = Number(new URL(u).searchParams.get('id'));
      return jsonResponse({ ok: true, user_id: id, banned: Boolean(lolsBanned.get(id)) });
    }
    if (u.startsWith('https://api.cas.chat/check')) {
      netCalls.push(['cas', u]);
      const id = Number(new URL(u).searchParams.get('user_id'));
      return jsonResponse({ ok: true, result: { offender: Boolean(casBanned.get(id)) } });
    }
    throw new Error('unexpected fetch: ' + u);
  }
  mockFetch.default = mockFetch;
  globalThis.fetch = mockFetch;
  const { createRequire } = await import('node:module');
  const require = createRequire(ROOT + '/package.json');
  const nfPath = require.resolve('node-fetch');
  require.cache[nfPath] = { id: nfPath, filename: nfPath, loaded: true, exports: mockFetch };

  const { handleUpdate } = await import(pathToFileURL(ROOT).href + '/lib/bot.js');
  const store = await import(pathToFileURL(ROOT).href + '/lib/store.js');
  const chatdata = await import(pathToFileURL(ROOT).href + '/lib/chatdata.js');
  const sandbox = await import(pathToFileURL(ROOT).href + '/lib/sandbox.js');

  let fails = 0;
  const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`); if (!cond) fails++; };
  const takeApi = () => apiCalls.splice(0);
  const takeNet = () => netCalls.splice(0);

  const chat = { id: -1001, type: 'supergroup', title: 'Тестовый чат' };
  let updateId = 1;
  const u = (extra) => ({ update_id: updateId++, ...extra });
  const msg = (from, text, message_id, extra = {}) => ({
    message_id, date: 1, chat, from, text,
    ...(text && text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}),
    ...extra,
  });
  const joinUpdate = (user, mid) => u({ message: msg(undefined, undefined, mid, { new_chat_members: [user] }) });
  const cbUpdate = (user, data) => u({ callback_query: { id: 'cb', from: user, chat_instance: 'ci', data, message: { message_id: 1500, date: 1, chat, from: { id: 999, is_bot: true, first_name: 'AntiSpam' } } } });

  await chatdata.saveChatInfo(chat, { active: true });
  await chatdata.saveSettings(chat.id, {});

  // 1. Join banned in LOLS -> silent ban + delete join service message, no welcome/captcha
  lolsBanned.set(1001, true);
  await handleUpdate(joinUpdate({ id: 1001, is_bot: false, first_name: 'BadLols' }, 500));
  let calls = takeApi(); takeNet();
  check('join banned (LOLS): banChatMember called', calls.some((c) => c.method === 'banChatMember' && Number(c.payload.user_id) === 1001), JSON.stringify(calls.map(c => c.method)));
  check('join banned: join service message deleted', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 500));
  check('join banned: no welcome/captcha sent', !calls.some((c) => c.method === 'sendMessage'));
  check('join banned: no trust record', (await sandbox.getTrust(chat.id, 1001)) === null);
  check('join banned: logged with spamDb filter', (await chatdata.getLogs(chat.id)).some((l) => l.filter === 'spamDb' && l.userId === 1001 && l.type === 'ban'));

  // 2. Join banned in CAS -> ban
  casBanned.set(1006, true);
  await handleUpdate(joinUpdate({ id: 1006, is_bot: false, first_name: 'BadCas' }, 501));
  calls = takeApi(); takeNet();
  check('join banned (CAS): banChatMember called', calls.some((c) => c.method === 'banChatMember' && Number(c.payload.user_id) === 1006), JSON.stringify(calls.map(c => c.method)));
  check('join banned (CAS): logged source', (await chatdata.getLogs(chat.id)).some((l) => l.userId === 1006 && /CAS/.test(l.reason || '')));

  // 3. Clean user 1002 joins -> captcha; pass -> trust record
  await handleUpdate(joinUpdate({ id: 1002, is_bot: false, first_name: 'Newbie' }, 502));
  calls = takeApi(); takeNet();
  check('clean join: captcha restricted', calls.some((c) => c.method === 'restrictChatMember' && Number(c.payload.user_id) === 1002 && c.payload.permissions?.can_send_messages === false));
  check('clean join: captcha message sent', calls.filter((c) => c.method === 'sendMessage').length >= 2);
  check('clean join: no trust record before captcha pass', (await sandbox.getTrust(chat.id, 1002)) === null);
  await handleUpdate(cbUpdate({ id: 1002, is_bot: false, first_name: 'Newbie' }, 'cap:1002:0'));
  takeApi(); takeNet();
  let tr = await sandbox.getTrust(chat.id, 1002);
  check('captcha pass -> trust record count 0 untrusted', tr && tr.count === 0 && tr.trusted === false);

  // 4. Untrusted messages: clean increments, links deleted & no increment
  const user1002 = { id: 1002, is_bot: false, first_name: 'Newbie' };
  const statsBeforeEdit = await chatdata.getStats(chat.id);
  await handleUpdate(u({ edited_message: { ...msg(user1002, 'Чистое отредактированное сообщение', 600), edit_date: 1 } }));
  takeApi(); takeNet();
  tr = await sandbox.getTrust(chat.id, 1002);
  const statsAfterEdit = await chatdata.getStats(chat.id);
  check('edited clean message does not increase trust', tr.count === 0 && tr.trusted === false, JSON.stringify(tr));
  check('edited clean message does not increase message stats', statsAfterEdit.messages === statsBeforeEdit.messages, `${statsBeforeEdit.messages} -> ${statsAfterEdit.messages}`);
  await handleUpdate(u({ message: msg(user1002, 'Привет, как дела?', 601) }));
  takeApi(); takeNet();
  tr = await sandbox.getTrust(chat.id, 1002);
  check('sandbox clean msg -> count 1', tr.count === 1 && tr.trusted === false, JSON.stringify(tr));

  await handleUpdate(u({ message: msg(user1002, 'Смотри https://spam.example', 602) }));
  calls = takeApi(); takeNet();
  tr = await sandbox.getTrust(chat.id, 1002);
  check('sandbox link deleted', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 602), JSON.stringify(calls.map(c => c.method)));
  check('sandbox link -> count stays 1', tr.count === 1 && tr.trusted === false, JSON.stringify(tr));
  check('sandbox link logged', (await chatdata.getLogs(chat.id)).some((l) => l.filter === 'sandbox' && l.userId === 1002));

  await handleUpdate(u({ message: msg(user1002, 'Вот youtube.com/watch?v=1', 603) }));
  calls = takeApi(); takeNet();
  check('sandbox blocks even allowed domain link', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 603), JSON.stringify(calls.map(c => c.method)));

  await handleUpdate(u({ message: msg(user1002, 'Нормальное сообщение два', 604) }));
  await handleUpdate(u({ message: msg(user1002, 'Нормальное сообщение три', 605) }));
  takeApi(); takeNet();
  tr = await sandbox.getTrust(chat.id, 1002);
  check('after 3 clean messages -> trusted', tr.count === 3 && tr.trusted === true, JSON.stringify(tr));

  // 5. Trusted user: regular filters apply (youtube allowed by allowDomains)
  await handleUpdate(u({ message: msg(user1002, 'Вот youtube.com/watch?v=2', 606) }));
  calls = takeApi(); takeNet();
  check('trusted user youtube link allowed by regular filter', !calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 606), JSON.stringify(calls.map(c => c.method)));
  await handleUpdate(u({ message: msg(user1002, 'Лучшее казино тут', 607) }));
  calls = takeApi(); takeNet();
  check('trusted user stop-word still moderated (delete + warn)', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 607) && calls.some((c) => c.method === 'sendMessage' && /предупреждение/.test(c.payload.text || '')), JSON.stringify(calls.map(c => c.method)));

  // 6. Bio check for newbie 1003
  bios.set(1003, 'Реклама https://spam.example промокод');
  await handleUpdate(joinUpdate({ id: 1003, is_bot: false, first_name: 'BioSpam' }, 510));
  await handleUpdate(cbUpdate({ id: 1003, is_bot: false, first_name: 'BioSpam' }, 'cap:1003:0'));
  takeApi(); takeNet();
  await handleUpdate(u({ message: msg({ id: 1003, is_bot: false, first_name: 'BioSpam' }, 'Привет всем', 610) }));
  calls = takeApi(); takeNet();
  tr = await sandbox.getTrust(chat.id, 1003);
  check('bio link+stopword -> sandbox violation', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 610), JSON.stringify(calls.map(c => c.method)));
  check('bio checked once, count stays 0', tr.bioChecked === true && tr.count === 0, JSON.stringify(tr));
  check('bio violation logged', (await chatdata.getLogs(chat.id)).some((l) => l.filter === 'sandbox' && l.userId === 1003 && /профил/i.test(l.reason || '')));

  // 7. Sandbox re-check external DB catches sleeper 1004
  await handleUpdate(joinUpdate({ id: 1004, is_bot: false, first_name: 'Sleeper' }, 520));
  await handleUpdate(cbUpdate({ id: 1004, is_bot: false, first_name: 'Sleeper' }, 'cap:1004:0'));
  takeApi(); takeNet();
  await store.setJSON('spamdb:1004:lols+cas', { hit: false, exp: Date.now() - 1000 }); // истёк кэш
  lolsBanned.set(1004, true);
  await handleUpdate(u({ message: msg({ id: 1004, is_bot: false, first_name: 'Sleeper' }, 'Я чистый, честно', 620) }));
  calls = takeApi(); takeNet();
  check('sandbox re-check DB -> ban sleeper', calls.some((c) => c.method === 'banChatMember' && Number(c.payload.user_id) === 1004), JSON.stringify(calls.map(c => c.method)));
  tr = await sandbox.getTrust(chat.id, 1004);
  check('sleeper trust count unchanged', tr.count === 0 && tr.trusted === false, JSON.stringify(tr));

  // 8. Channel sender message -> delete + banChatSenderChat
  await handleUpdate(u({ message: msg({ id: 1005, is_bot: false, first_name: 'Sender' }, 'Купи слона', 630, { sender_chat: { id: -100999, type: 'channel', title: 'Ad Channel' } }) }));
  calls = takeApi(); takeNet();
  check('channel sender: message deleted', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 630));
  check('channel sender: banChatSenderChat called', calls.some((c) => c.method === 'banChatSenderChat' && Number(c.payload.sender_chat_id) === -100999), JSON.stringify(calls.map(c => c.method)));
  check('channel sender logged', (await chatdata.getLogs(chat.id)).some((l) => l.filter === 'channelSenders' && l.userId === -100999));

  // 9. Anonymous admin (sender_chat = chat itself) is ignored
  await handleUpdate(u({ message: msg({ id: 1, is_bot: false, first_name: 'Admin' }, 'Анонс от админа', 631, { sender_chat: { id: chat.id, type: 'supergroup', title: 'Тестовый чат' } }) }));
  calls = takeApi(); takeNet();
  check('anonymous admin message untouched', calls.length === 0, JSON.stringify(calls.map(c => c.method)));

  // 10. Edited message is moderated too (spam added after editing)
  await handleUpdate(u({ edited_message: msg({ id: 1002, is_bot: false, first_name: 'Newbie' }, 'Лучшее казино тут', 640) }));
  calls = takeApi(); takeNet();
  check('edited message stop-word deleted', calls.some((c) => c.method === 'deleteMessage' && Number(c.payload.message_id) === 640), JSON.stringify(calls.map(c => c.method)));
  check('edited message stop-word warned', calls.some((c) => c.method === 'sendMessage' && /предупреждение/.test(c.payload.text || '')), JSON.stringify(calls.map(c => c.method)));

  console.log(fails ? `\n${fails} FAILED` : '\nALL NEW E2E TESTS PASSED');
    assert.equal(fails, 0, `${fails} checks failed`);});
