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
const { registerGeneralCommands } = await import(lib('bot/commands/general.js'));
const { registerWarningCommands } = await import(lib('bot/commands/warnings.js'));
const { registerModerationCommands } = await import(lib('bot/commands/moderation.js'));
const { registerChatLifecycleEvents } = await import(lib('bot/events/chat-lifecycle.js'));
const { registerMemberJoinEvents } = await import(lib('bot/events/member-join.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const apiCalls = [];
let msgSeq = 1000;
const mockApi = {
  sendMessage: async (chatId, text, options) => {
    apiCalls.push(['sendMessage', chatId, text, options]);
    return { message_id: ++msgSeq };
  },
  deleteMessage: async (chatId, messageId) => {
    apiCalls.push(['deleteMessage', chatId, messageId]);
    return true;
  },
  banChatMember: async (chatId, userId) => {
    apiCalls.push(['banChatMember', chatId, userId]);
    return true;
  },
  unbanChatMember: async (chatId, userId, options) => {
    apiCalls.push(['unbanChatMember', chatId, userId, options]);
    return true;
  },
  restrictChatMember: async (chatId, userId, permissions, options) => {
    apiCalls.push(['restrictChatMember', chatId, userId, permissions, options]);
    return true;
  },
  pinChatMessage: async (chatId, messageId, options) => {
    apiCalls.push(['pinChatMessage', chatId, messageId, options]);
    return true;
  },
  unpinChatMessage: async (chatId, messageId) => {
    apiCalls.push(['unpinChatMessage', chatId, messageId]);
    return true;
  },
  banChatSenderChat: async (chatId, senderChatId) => {
    apiCalls.push(['banChatSenderChat', chatId, senderChatId]);
    return true;
  },
  getChatMember: async (chatId, userId) => ({
    status: Number(userId) === 111 ? 'administrator' : 'member',
    custom_title: '',
  }),
  getChat: async () => ({ permissions: { can_send_messages: true }, bio: '' }),
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

function makeCtx({ chatId, userId = 111, type = 'supergroup', match = '', replyTo = null, msgId = 500 } = {}) {
  const msg = { message_id: msgId };
  if (replyTo) msg.reply_to_message = replyTo;
  return {
    api: mockApi,
    chat: { id: chatId, type, title: 'Test Chat' },
    from: { id: userId, first_name: 'Admin', username: 'admin' },
    msg,
    match,
    me: { username: 'test_bot' },
    reply: async (text) => {
      apiCalls.push(['reply', text]);
    },
  };
}

const commands = new Map();
const events = new Map();
const bot = {
  command: (name, fn) => commands.set(name, fn),
  on: (event, fn) => {
    if (!events.has(event)) events.set(event, []);
    events.get(event).push(fn);
  },
};
registerGeneralCommands(bot);
registerWarningCommands(bot);
registerModerationCommands(bot);
registerChatLifecycleEvents(bot);
registerMemberJoinEvents(bot);

test('bot commands and lifecycle events', async () => {
  const sentTexts = () => apiCalls.filter((c) => c[0] === 'sendMessage').map((c) => c[2]);

  // /rules и /setrules
  {
    const chatId = -9100;
    await chatdata.saveSettings(chatId, { rules: { text: 'Будьте вежливы' } });
    apiCalls.length = 0;
    await commands.get('rules')(makeCtx({ chatId }));
    const text = sentTexts()[0] || '';
    const call = apiCalls.find((c) => c[0] === 'sendMessage');
    check('/rules replies with rules and rules page button', text.includes('Будьте вежливы') && call?.[3]?.reply_markup?.inline_keyboard?.[0]?.[0]?.url?.includes(`/rules/${chatId}`), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('setrules')(makeCtx({ chatId, match: '1. Новое правило' }));
    check('/setrules saves rules and logs', (await chatdata.getSettings(chatId)).rules.text === '1. Новое правило' && sentTexts().some((t) => /обновлены/i.test(t)) && (await chatdata.getLogs(chatId)).some((l) => l.type === 'settings'), JSON.stringify(apiCalls));
  }

  // /report и /warns
  {
    const chatId = -9101;
    await store.kvDel(`reportcd:${chatId}:222`);
    apiCalls.length = 0;
    await commands.get('report')(makeCtx({
      chatId,
      userId: 222,
      replyTo: { from: { id: 3333, first_name: 'Spammer' }, text: 'купите ссылку' },
      match: 'спам',
    }));
    const logs = await chatdata.getLogs(chatId);
    check('/report logs report and confirms', sentTexts().some((t) => /Жалоба отправлена/.test(t)) && logs.some((l) => l.type === 'report' && l.userId === 3333 && l.reason === 'спам'), JSON.stringify({ apiCalls, logs }));

    await chatdata.saveWarns(chatId, 3333, [{ reason: 'спам', at: Date.now(), by: 'bot' }], 14);
    apiCalls.length = 0;
    await commands.get('warns')(makeCtx({ chatId, userId: 222, match: '3333' }));
    check('/warns lists active warnings', sentTexts().some((t) => /Предупреждения/.test(t) && /1\/3/.test(t) && /спам/.test(t)), JSON.stringify(apiCalls));
  }

  // /ban, /kick
  {
    const chatId = -9102;
    apiCalls.length = 0;
    await commands.get('ban')(makeCtx({ chatId, match: '2222 спам' }));
    check('/ban bans user and logs', apiCalls.some((c) => c[0] === 'banChatMember' && c[1] === chatId && c[2] === 2222) && sentTexts().some((t) => /забанен/.test(t)) && (await chatdata.getLogs(chatId)).some((l) => l.type === 'ban' && l.userId === 2222), JSON.stringify(apiCalls));

    const chatId2 = -9103;
    apiCalls.length = 0;
    await commands.get('kick')(makeCtx({ chatId: chatId2, match: '2222 причина' }));
    check('/kick bans then unbans user', apiCalls.some((c) => c[0] === 'banChatMember' && c[2] === 2222) && apiCalls.some((c) => c[0] === 'unbanChatMember' && c[2] === 2222) && sentTexts().some((t) => /исключён/.test(t)), JSON.stringify(apiCalls));
  }

  // /mute, /unmute
  {
    const chatId = -9104;
    apiCalls.length = 0;
    await commands.get('mute')(makeCtx({ chatId, match: '10m 2222 флуд' }));
    const muteCall = apiCalls.find((c) => c[0] === 'restrictChatMember' && c[2] === 2222);
    check('/mute restricts user with duration', Boolean(muteCall) && muteCall[4]?.until_date > Math.floor(Date.now() / 1000) + 500 && sentTexts().some((t) => /мут/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('unmute')(makeCtx({ chatId, match: '2222' }));
    check('/unmute restores permissions', apiCalls.some((c) => c[0] === 'restrictChatMember' && c[2] === 2222) && sentTexts().some((t) => /сняты ограничения/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('mute')(makeCtx({ chatId, match: '' }));
    check('/mute without target shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    apiCalls.length = 0;
    await commands.get('mute')(makeCtx({ chatId, match: '0111' }));
    check('/mute rejects self target', sentTexts().some((t) => /Нельзя замутить самого себя/.test(t)));

    const origRestrict = mockApi.restrictChatMember;
    mockApi.restrictChatMember = async () => { throw new Error('mute denied'); };
    apiCalls.length = 0;
    await commands.get('mute')(makeCtx({ chatId, match: '10m 2222 флуд' }));
    check('/mute reports API error', sentTexts().some((t) => /Не удалось замутить/.test(t)));

    apiCalls.length = 0;
    await commands.get('unmute')(makeCtx({ chatId, match: '' }));
    check('/unmute without target shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    apiCalls.length = 0;
    await commands.get('unmute')(makeCtx({ chatId, match: '2222' }));
    check('/unmute reports API error', sentTexts().some((t) => /Не удалось снять ограничения/.test(t)));
    mockApi.restrictChatMember = origRestrict;
  }

  // /purge, /del, /pin
  {
    const chatId = -9105;
    apiCalls.length = 0;
    await commands.get('purge')(makeCtx({ chatId, msgId: 12, replyTo: { message_id: 10 } }));
    const deleted = apiCalls.filter((c) => c[0] === 'deleteMessage').map((c) => c[2]);
    check('/purge deletes range and logs', [10, 11, 12].every((id) => deleted.includes(id)) && (await chatdata.getLogs(chatId)).some((l) => l.type === 'manual_delete'), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('del')(makeCtx({ chatId, msgId: 20, replyTo: { message_id: 19 } }));
    const delIds = apiCalls.filter((c) => c[0] === 'deleteMessage').map((c) => c[2]);
    check('/del deletes replied message and command', delIds.includes(19) && delIds.includes(20), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('pin')(makeCtx({ chatId, replyTo: { message_id: 30 } }));
    check('/pin pins replied message', apiCalls.some((c) => c[0] === 'pinChatMessage' && c[2] === 30) && sentTexts().some((t) => /закреплено/.test(t)), JSON.stringify(apiCalls));
  }

  // /warn, /unwarn, /resetwarns
  {
    const chatId = -9106;
    apiCalls.length = 0;
    await commands.get('warn')(makeCtx({ chatId, match: '2222 причина' }));
    check('/warn adds warning', (await chatdata.getWarns(chatId, 2222, 14)).length === 1 && sentTexts().some((t) => /предупреждение 1\/3/.test(t)), JSON.stringify(apiCalls));

    await commands.get('unwarn')(makeCtx({ chatId, match: '2222' }));
    check('/unwarn removes warning', (await chatdata.getWarns(chatId, 2222, 14)).length === 0 && sentTexts().some((t) => /Снято последнее предупреждение/.test(t)));
    await chatdata.saveWarns(chatId, 2222, [{ reason: 'x', at: Date.now(), by: 'bot' }], 14);
    await commands.get('resetwarns')(makeCtx({ chatId, match: '2222' }));
    check('/resetwarns clears warnings', (await chatdata.getWarns(chatId, 2222, 14)).length === 0 && sentTexts().some((t) => /Все предупреждения сняты/.test(t)));
  }

  // /id, /rules без текста, /setrules без текста
  {
    const chatId = -9107;
    await chatdata.saveSettings(chatId, { rules: { text: '' } });
    apiCalls.length = 0;
    await commands.get('id')(makeCtx({ chatId, replyTo: { from: { id: 5555, username: 'who' } } }));
    check('/id returns chat/user/replied ids', sentTexts().some((t) => t.includes(String(chatId)) && t.includes('5555') && t.includes('@who')), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('rules')(makeCtx({ chatId }));
    check('/rules handles empty rules', sentTexts().some((t) => /не заданы/.test(t)));

    apiCalls.length = 0;
    await commands.get('setrules')(makeCtx({ chatId, match: '' }));
    check('/setrules without text shows hint', sentTexts().some((t) => /Напишите текст правил/.test(t)));
  }

  // /purge, /del, /pin, /unpin — error/edge ветки
  {
    const chatId = -9108;
    apiCalls.length = 0;
    await commands.get('purge')(makeCtx({ chatId }));
    check('/purge without reply shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    apiCalls.length = 0;
    await commands.get('purge')(makeCtx({ chatId, msgId: 105, replyTo: { message_id: 1 } }));
    check('/purge rejects too large range', sentTexts().some((t) => /Слишком большой диапазон/.test(t)));

    const origDelete = mockApi.deleteMessage;
    mockApi.deleteMessage = async () => { throw new Error('delete denied'); };
    apiCalls.length = 0;
    await commands.get('purge')(makeCtx({ chatId, msgId: 12, replyTo: { message_id: 10 } }));
    check('/purge reports zero deleted', sentTexts().some((t) => /Не удалось удалить сообщения/.test(t)));
    mockApi.deleteMessage = origDelete;

    apiCalls.length = 0;
    await commands.get('del')(makeCtx({ chatId }));
    check('/del without reply shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    apiCalls.length = 0;
    await commands.get('pin')(makeCtx({ chatId }));
    check('/pin without reply shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    const origPin = mockApi.pinChatMessage;
    mockApi.pinChatMessage = async () => { throw new Error('pin denied'); };
    apiCalls.length = 0;
    await commands.get('pin')(makeCtx({ chatId, replyTo: { message_id: 30 } }));
    check('/pin reports API error', sentTexts().some((t) => /Не удалось закрепить/.test(t)));
    mockApi.pinChatMessage = origPin;

    apiCalls.length = 0;
    await commands.get('unpin')(makeCtx({ chatId, replyTo: { message_id: 31 } }));
    check('/unpin with reply unpins message', apiCalls.some((c) => c[0] === 'unpinChatMessage' && c[2] === 31) && sentTexts().some((t) => /откреплено/.test(t)));

    apiCalls.length = 0;
    await commands.get('unpin')(makeCtx({ chatId }));
    check('/unpin without reply unpins all', apiCalls.some((c) => c[0] === 'unpinChatMessage' && c[2] === undefined));

    const origUnpin = mockApi.unpinChatMessage;
    mockApi.unpinChatMessage = async () => { throw new Error('unpin denied'); };
    apiCalls.length = 0;
    await commands.get('unpin')(makeCtx({ chatId, replyTo: { message_id: 31 } }));
    check('/unpin reports API error', sentTexts().some((t) => /Не удалось открепить/.test(t)));
    mockApi.unpinChatMessage = origUnpin;
  }

  // /ban, /kick, /unban — дополнительные ветки
  {
    const chatId = -9109;
    await store.kvDel(`member:${chatId}:2222`);
    apiCalls.length = 0;
    await commands.get('ban')(makeCtx({ chatId, userId: 2222, match: '2222' }));
    check('/ban denies non-admin', sentTexts().some((t) => /только администраторам/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('ban')(makeCtx({ chatId, match: '' }));
    check('/ban without target shows hint', sentTexts().some((t) => /Ответьте на сообщение/.test(t)));

    apiCalls.length = 0;
    await commands.get('ban')(makeCtx({ chatId, match: '0111' }));
    check('/ban rejects self target', sentTexts().some((t) => /Нельзя применить команду к самому себе/.test(t)), JSON.stringify(apiCalls));

    const origBan = mockApi.banChatMember;
    mockApi.banChatMember = async () => { throw new Error('ban denied'); };
    apiCalls.length = 0;
    await commands.get('ban')(makeCtx({ chatId, match: '2222 спам' }));
    check('/ban reports API error', sentTexts().some((t) => /Не удалось выполнить действие/.test(t)), JSON.stringify(apiCalls));
    mockApi.banChatMember = origBan;

    apiCalls.length = 0;
    await commands.get('unban')(makeCtx({ chatId, match: '2222' }));
    check('/unban unbans user and logs', apiCalls.some((c) => c[0] === 'unbanChatMember' && c[2] === 2222) && sentTexts().some((t) => /разбанен/.test(t)) && (await chatdata.getLogs(chatId)).some((l) => l.type === 'unban'), JSON.stringify(apiCalls));

    const origUnban = mockApi.unbanChatMember;
    mockApi.unbanChatMember = async () => { throw new Error('unban denied'); };
    apiCalls.length = 0;
    await commands.get('unban')(makeCtx({ chatId, match: '2222' }));
    check('/unban reports API error', sentTexts().some((t) => /Не удалось выполнить действие/.test(t)), JSON.stringify(apiCalls));
    mockApi.unbanChatMember = origUnban;
  }

  // /help, /start, /admin, /settings, /panel
  {
    const chatId = -9111;
    process.env.ADMIN_IDS = '111';
    apiCalls.length = 0;
    await commands.get('help')(makeCtx({ chatId: 111, userId: 111, type: 'private' }));
    check('/help private for global admin mentions admin panel', sentTexts().some((t) => /Вы администратор бота/.test(t) && /Ваш ID/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('start')(makeCtx({ chatId: 111, userId: 111, type: 'private', match: 'admin' }));
    const startCall = apiCalls.find((c) => c[0] === 'sendMessage');
    check('/start admin opens private admin panel', startCall?.[3]?.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url === 'https://asb.example.vercel.app/admin', JSON.stringify(apiCalls));
    delete process.env.ADMIN_IDS;

    apiCalls.length = 0;
    await commands.get('help')(makeCtx({ chatId, userId: 111, type: 'supergroup' }));
    check('/help group sends help text', sentTexts().some((t) => /Команды для всех/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('admin')(makeCtx({ chatId, userId: 111, type: 'supergroup' }));
    check('/admin in group opens chat panel', sentTexts().some((t) => /Настройки чата открываются/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('settings')(makeCtx({ chatId, userId: 111, type: 'supergroup' }));
    check('/settings in group opens chat panel', sentTexts().some((t) => /Настройки чата открываются/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('panel')(makeCtx({ chatId, userId: 111, type: 'supergroup' }));
    check('/panel in group opens chat panel', sentTexts().some((t) => /Настройки чата открываются/.test(t)), JSON.stringify(apiCalls));

    await store.kvDel(`member:${chatId}:2222`);
    apiCalls.length = 0;
    await commands.get('admin')(makeCtx({ chatId, userId: 2222, type: 'supergroup' }));
    check('/admin in group denies non-admin', sentTexts().some((t) => /только администраторам/.test(t)), JSON.stringify(apiCalls));

    apiCalls.length = 0;
    await commands.get('settings')(makeCtx({ chatId: 111, userId: 111, type: 'private' }));
    check('/settings in private opens admin panel', sentTexts().some((t) => /Панель управления антиспам-ботом|нет прав администратора/.test(t)), JSON.stringify(apiCalls));
  }

  // /help в личке
  {
    apiCalls.length = 0;
    await commands.get('help')(makeCtx({ chatId: 111, userId: 111, type: 'private' }));
    check('/help in private includes user id', sentTexts().some((t) => /Ваш ID/.test(t) && /Антиспам-бот/.test(t)), JSON.stringify(apiCalls));
  }

  // my_chat_member: добавление и удаление бота
  {
    const handler = events.get('my_chat_member')[0];
    const chat = { id: -9120, type: 'group', title: 'Life Chat' };
    apiCalls.length = 0;
    await handler({
      api: mockApi,
      myChatMember: { chat, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member' } },
    });
    check('my_chat_member: bot added saves chat and sends hello', (await chatdata.getChatInfo(chat.id))?.active === true && sentTexts().some((t) => /Спасибо, что добавили/.test(t)), JSON.stringify(apiCalls));

    await handler({
      api: mockApi,
      myChatMember: { chat, old_chat_member: { status: 'member' }, new_chat_member: { status: 'left' } },
    });
    check('my_chat_member: bot removed marks chat inactive', (await chatdata.getChatInfo(chat.id))?.active === false);
  }

  // chat_member: новый участник -> приветствие
  {
    const handler = events.get('chat_member')[0];
    const chat = { id: -9121, type: 'group', title: 'Join Chat' };
    await chatdata.saveSettings(chat.id, {
      enabled: true,
      welcome: { enabled: true, text: 'Привет, {name}!' },
      captcha: { enabled: false },
      sandbox: { enabled: false },
      spamDb: { enabled: false },
    });
    apiCalls.length = 0;
    await handler({
      api: mockApi,
      chatMember: {
        chat,
        old_chat_member: { status: 'left' },
        new_chat_member: { status: 'member', user: { id: 444, is_bot: false, first_name: 'Newbie' } },
      },
    });
    check('chat_member: joined user gets welcome and chat saved', sentTexts().some((t) => /Привет/.test(t)) && (await chatdata.getChatInfo(chat.id))?.title === 'Join Chat', JSON.stringify(apiCalls));
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL BOT COMMAND TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
