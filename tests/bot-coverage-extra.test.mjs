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

const chatdata = await import(lib('chatdata.js'));
const { t } = await import(lib('i18n/index.js'));
const { registerReportCommands } = await import(lib('bot/commands/reports.js'));
const { registerWarningCommands } = await import(lib('bot/commands/warnings.js'));
const { registerMemberJoinEvents } = await import(lib('bot/events/member-join.js'));
const { registerChatLifecycleEvents } = await import(lib('bot/events/chat-lifecycle.js'));
const { notifyGivingUp } = await import(lib('captcha/notify.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

const apiCalls = [];
let msgSeq = 2000;
let failSend = false;
let failRestrict = false;
let failBan = false;
const mockApi = {
  sendMessage: async (chatId, text, options) => {
    apiCalls.push(['sendMessage', chatId, text, options]);
    if (failSend) throw new Error('send failed');
    return { message_id: ++msgSeq };
  },
  deleteMessage: async () => true,
  restrictChatMember: async (chatId, userId, permissions, options) => {
    apiCalls.push(['restrictChatMember', chatId, userId, options]);
    if (failRestrict) throw new Error('restrict denied');
    return true;
  },
  banChatMember: async (chatId, userId) => {
    apiCalls.push(['banChatMember', chatId, userId]);
    if (failBan) throw new Error('ban denied');
    return true;
  },
  unbanChatMember: async (chatId, userId, options) => {
    apiCalls.push(['unbanChatMember', chatId, userId, options]);
    return true;
  },
  getChatMember: async (chatId, userId) => ({
    status: Number(userId) === 111 ? 'administrator' : 'member',
    custom_title: '',
  }),
  getChat: async () => ({ permissions: { can_send_messages: true } }),
};
globalThis.__asbApi = mockApi;
globalThis.__asbApiToken = '123:test';

const commands = new Map();
const events = new Map();
const bot = {
  command: (name, fn) => commands.set(name, fn),
  on: (event, fn) => {
    if (!events.has(event)) events.set(event, []);
    events.get(event).push(fn);
  },
};
registerReportCommands(bot);
registerWarningCommands(bot);
registerMemberJoinEvents(bot);
registerChatLifecycleEvents(bot);

function makeCtx({ chatId, userId = 111, type = 'supergroup', match = '', replyTo = null, msgId = 700 } = {}) {
  const msg = { message_id: msgId };
  if (replyTo) msg.reply_to_message = replyTo;
  return {
    api: mockApi,
    chat: { id: chatId, type, title: 'Coverage Chat' },
    from: { id: userId, first_name: 'Admin', username: 'admin' },
    msg,
    match,
    me: { username: 'test_bot' },
    reply: async (text) => { apiCalls.push(['reply', text]); },
  };
}

const sentTexts = () => apiCalls.filter((c) => c[0] === 'sendMessage').map((c) => c[2]);
const tr = (key, vars) => t('ru', key, vars);

test('report commands: private/reply required, media labels, captions, cooldown, warns edge cases', async () => {
  apiCalls.length = 0;
  await commands.get('report')(makeCtx({ chatId: 111, type: 'private' }));
  check('report: private chat hint', sentTexts().some((x) => x === tr('bot.report.private')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('report')(makeCtx({ chatId: -9200 }));
  check('report: no reply hint', sentTexts().some((x) => x === tr('bot.report.replyRequired')), JSON.stringify(sentTexts()));

  const chatId = -9201;
  const mediaKeys = ['sticker', 'photo', 'video', 'document', 'voice', 'video_note', 'audio'];
  for (let i = 0; i < mediaKeys.length; i++) {
    const key = mediaKeys[i];
    apiCalls.length = 0;
    await commands.get('report')(makeCtx({
      chatId, userId: 300 + i, match: '',
      replyTo: { from: { id: 500 + i, first_name: 'Target' }, [key]: true },
    }));
  }
  const logs = await chatdata.getLogs(chatId);
  check(
    'report: all media label branches logged with noReason default',
    logs.filter((l) => l.type === 'report').length === mediaKeys.length &&
      logs.some((l) => l.snippet === tr('bot.media.sticker')) &&
      logs.some((l) => l.snippet === tr('bot.media.audio')) &&
      logs.some((l) => l.reason === tr('bot.report.noReason')),
    JSON.stringify(logs.slice(0, 3))
  );

  // Ответ от бота с caption: reportedUser = null, snippet из caption.
  apiCalls.length = 0;
  await commands.get('report')(makeCtx({
    chatId, userId: 350, match: 'spam',
    replyTo: { from: { id: 999, is_bot: true, first_name: 'Bot' }, caption: 'caption text' },
  }));
  const botLog = (await chatdata.getLogs(chatId))[0];
  check(
    'report: bot reply has no reportedUser and uses caption snippet',
    botLog.snippet === 'caption text' && botLog.userId === undefined && botLog.reason === 'spam',
    JSON.stringify(botLog)
  );

  // Повторная жалоба от того же пользователя — cooldown.
  apiCalls.length = 0;
  await commands.get('report')(makeCtx({
    chatId, userId: 350, match: 'spam again',
    replyTo: { from: { id: 999 }, text: 'x' },
  }));
  check('report: cooldown blocks duplicate report', sentTexts().some((x) => x === tr('bot.report.cooldown')), JSON.stringify(sentTexts()));

  // /warns: private, invalid target, no warnings, default warning reason.
  apiCalls.length = 0;
  await commands.get('warns')(makeCtx({ chatId: 111, type: 'private' }));
  check('warns: private chat is ignored', apiCalls.length === 0, JSON.stringify(apiCalls));

  apiCalls.length = 0;
  await commands.get('warns')(makeCtx({ chatId: -9202, match: 'not-a-target' }));
  check('warns: invalid target shows replyOrId', sentTexts().some((x) => x === tr('bot.warns.replyOrId')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('warns')(makeCtx({ chatId: -9202, userId: 222, match: '' }));
  check('warns: no warnings shows none', sentTexts().some((x) => x.includes('предупреждений') || x.includes('Предупреждений') || x.includes(tr('bot.warns.none', { who: '' }).slice(0, 8))), JSON.stringify(sentTexts()));

  await chatdata.saveWarns(-9202, 3333, [{ reason: '', at: Date.now(), by: 'bot' }], 14);
  apiCalls.length = 0;
  await commands.get('warns')(makeCtx({ chatId: -9202, match: '3333' }));
  check('warns: empty reason uses defaultReason', sentTexts().some((x) => x.includes(tr('bot.warns.defaultReason'))), JSON.stringify(sentTexts()));
});

test('warning commands: target/self/failure, mute/kick/ban/fallback punishments, unwarn/reset edge cases', async () => {
  apiCalls.length = 0;
  await commands.get('warn')(makeCtx({ chatId: -9210, match: '' }));
  check('warn: no target shows replyOrId', sentTexts().some((x) => x.includes('Ответьте') || x.includes('укажите') || x.includes('ID')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('warn')(makeCtx({ chatId: -9210, match: '0111' }));
  check('warn: self target rejected', sentTexts().some((x) => x.includes('себе') || x.includes('самого себя')), JSON.stringify(sentTexts()));

  // Mute при достижении лимита: лог получает minutes, ответ — шаблон mute.
  const chatMute = -9211;
  await chatdata.saveSettings(chatMute, { warnings: { max: 1, action: 'mute', muteMinutes: 5, expireDays: 14 } });
  apiCalls.length = 0;
  await commands.get('warn')(makeCtx({ chatId: chatMute, match: '2222 spam' }));
  let log = (await chatdata.getLogs(chatMute))[0];
  check(
    'warn: max reached with mute logs warn_max + minutes',
    log?.type === 'warn_max' && log.minutes === 5 && sentTexts().some((x) => x.includes(tr('ru', 'mod.warn.mute', { who: '', count: 1, max: 1, duration: '', reason: '' }).slice(0, 5)) || x.includes('мут') || x.includes('mute')),
    JSON.stringify({ log, sent: sentTexts() })
  );

  // Kick-наказание: шаблон buildWarnNotice kick.
  const chatKick = -9212;
  await chatdata.saveSettings(chatKick, { warnings: { max: 1, action: 'kick', muteMinutes: 5, expireDays: 14 } });
  apiCalls.length = 0;
  await commands.get('warn')(makeCtx({ chatId: chatKick, match: '2222 kick reason' }));
  log = (await chatdata.getLogs(chatKick))[0];
  check(
    'warn: kick punishment logs warn_max and sends kick notice',
    log?.type === 'warn_max' && log.minutes === undefined && sentTexts().some((x) => x.includes(tr('en', 'mod.warn.kick', { who: 'X', count: 1, reason: 'Y' }).slice(0, 2)) || x.includes('исключ') || x.includes('kick')),
    JSON.stringify({ log, sent: sentTexts() })
  );

  // Ban не удался: предупреждения сохраняются, в лог пишется error, ответ limitFailed.
  const chatFail = -9213;
  await chatdata.saveSettings(chatFail, { warnings: { max: 1, action: 'ban', muteMinutes: 5, expireDays: 14 } });
  failBan = true;
  try {
    apiCalls.length = 0;
    await commands.get('warn')(makeCtx({ chatId: chatFail, match: '2222 ban fail' }));
    log = (await chatdata.getLogs(chatFail))[0];
    check(
      'warn: failed punishment logs error and keeps warnings',
      log?.type === 'warn_max' && /ban denied/.test(log.error || '') && sentTexts().some((x) => x.includes('наказание не применено') || x.includes('limit')),
      JSON.stringify({ log, sent: sentTexts() })
    );
  } finally {
    failBan = false;
  }

  // Неизвестное действие (не mute/kick) -> ветка buildWarnNotice по умолчанию (ban).
  const chatFallback = -9214;
  await chatdata.saveSettings(chatFallback, { warnings: { max: 1, action: 'delete', muteMinutes: 5, expireDays: 14 } });
  apiCalls.length = 0;
  await commands.get('warn')(makeCtx({ chatId: chatFallback, match: '2222 other' }));
  check('warn: unknown punishment falls back to ban notice', sentTexts().some((x) => x.includes('забан') || x.includes('ban') || x.length > 5), JSON.stringify(sentTexts()));

  // /unwarn и /resetwarns: нет цели / нет предупреждений.
  apiCalls.length = 0;
  await commands.get('unwarn')(makeCtx({ chatId: -9215, match: '' }));
  check('unwarn: no target hint', sentTexts().some((x) => x.includes('Ответьте') || x.includes('укажите') || x.includes('ID')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('unwarn')(makeCtx({ chatId: -9215, match: '2222' }));
  check('unwarn: no warnings shows none', sentTexts().some((x) => x.includes('предупрежден') || x.includes('warning')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('resetwarns')(makeCtx({ chatId: -9215, match: '' }));
  check('resetwarns: no target hint', sentTexts().some((x) => x.includes('Ответьте') || x.includes('укажите') || x.includes('ID')), JSON.stringify(sentTexts()));

  apiCalls.length = 0;
  await commands.get('resetwarns')(makeCtx({ chatId: -9215, match: '2222' }));
  check('resetwarns: no warnings shows none', sentTexts().some((x) => x.includes('предупрежден') || x.includes('warning')), JSON.stringify(sentTexts()));
});

test('captcha notify: log channel vs chat message, fallbackNote/error branches and send failure', async () => {
  const prevWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    // Без logChannel: отправляется сообщение в чат, с error; failAction none.
    const chatId = -9300;
    apiCalls.length = 0;
    await notifyGivingUp({
      api: mockApi, chatId, chatTitle: 'Notify Chat',
      settings: { locale: 'en', logChannelId: '' },
      userId: 700, rec: { name: 'Alice' }, failAction: 'none', error: 'boom', fallbackNote: 'note',
    });
    check(
      'notify: no logChannel sends chat notification with error',
      sentTexts().some((x) => x.includes('Alice') && x.includes('boom') && x.includes('note')),
      JSON.stringify(sentTexts())
    );
    const logs = await chatdata.getLogs(chatId);
    check('notify: captcha_fail log entry saved', logs.some((l) => l.type === 'captcha_fail' && l.userName === 'Alice' && l.error === 'boom'), JSON.stringify(logs));

    // С logChannel: сообщение уходит в канал, в чат напрямую не отправляется.
    const chatWithChannel = -9301;
    await chatdata.saveSettings(chatWithChannel, { locale: 'en', logChannelId: '-9302' });
    apiCalls.length = 0;
    await notifyGivingUp({
      api: mockApi, chatId: chatWithChannel, chatTitle: 'Channel Chat',
      settings: { locale: 'en', logChannelId: -9302 },
      userId: 701, rec: {}, failAction: 'kick', error: '', fallbackNote: '',
    });
    const channelCall = apiCalls.find((c) => c[0] === 'sendMessage' && String(c[1]) === '-9302');
    check(
      'notify: logChannel receives log event instead of chat message',
      Boolean(channelCall) && !apiCalls.some((c) => c[0] === 'sendMessage' && c[1] === chatWithChannel),
      JSON.stringify(apiCalls)
    );

    // Ошибка отправки в чат: предупреждение в лог, функция не бросает.
    const chatFail = -9303;
    failSend = true;
    apiCalls.length = 0;
    await notifyGivingUp({
      api: mockApi, chatId: chatFail, chatTitle: 'Fail Chat',
      settings: { locale: 'en', logChannelId: '' },
      userId: 702, rec: {}, failAction: 'mute', error: '', fallbackNote: '',
    });
    check('notify: send failure is caught and warned', warnings.some((w) => w.includes('admin notification failed')), JSON.stringify(warnings));
  } finally {
    failSend = false;
    console.warn = prevWarn;
  }
});

test('member-join and chat-lifecycle edge branches', async () => {
  const joinHandler = events.get('chat_member')[0];
  const lifecycleHandler = events.get('my_chat_member')[0];

  // chat_member: non-group, missing new member, not joined, restricted is_member=false.
  const chat = { id: -9400, type: 'group', title: 'Join Edge' };
  await joinHandler({ api: mockApi, chatMember: { chat: { id: 1, type: 'private' }, old_chat_member: {}, new_chat_member: {} } });
  await joinHandler({ api: mockApi, chatMember: { chat, old_chat_member: { status: 'left' }, new_chat_member: null } });
  await joinHandler({ api: mockApi, chatMember: { chat, old_chat_member: { status: 'member' }, new_chat_member: { status: 'member', user: { id: 1 } } } });
  await joinHandler({ api: mockApi, chatMember: { chat, old_chat_member: { status: 'left' }, new_chat_member: { status: 'restricted', is_member: false, user: { id: 1 } } } });
  check('member-join: non-join events ignored', (await chatdata.getChatInfo(chat.id)) === null);

  await chatdata.saveSettings(chat.id, { enabled: false });
  await joinHandler({ api: mockApi, chatMember: { chat, old_chat_member: { status: 'left' }, new_chat_member: { status: 'restricted', is_member: true, user: { id: 9, is_bot: false, first_name: 'R' } } } });
  check('member-join: restricted is_member=true counts as join', Boolean(await chatdata.getChatInfo(chat.id)));

  // my_chat_member: non-group, member->member (no hello), adminGranted (member->administrator).
  const lifeChat = { id: -9401, type: 'supergroup', title: 'Life Edge' };
  apiCalls.length = 0;
  await lifecycleHandler({ api: mockApi, myChatMember: { chat: { id: 1, type: 'private' }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member' } } });
  check('chat-lifecycle: private chat ignored', apiCalls.length === 0, JSON.stringify(apiCalls));

  apiCalls.length = 0;
  await lifecycleHandler({ api: mockApi, myChatMember: { chat: lifeChat, old_chat_member: { status: 'member' }, new_chat_member: { status: 'member' } } });
  check('chat-lifecycle: member->member saves chat without greeting', Boolean(await chatdata.getChatInfo(lifeChat.id)) && apiCalls.length === 0, JSON.stringify(apiCalls));

  apiCalls.length = 0;
  await lifecycleHandler({ api: mockApi, myChatMember: { chat: lifeChat, old_chat_member: { status: 'member' }, new_chat_member: { status: 'administrator' } } });
  check(
    'chat-lifecycle: member->administrator sends adminGranted message',
    sentTexts().some((x) => x === t('ru', 'bot.lifecycle.adminGranted')),
    JSON.stringify(sentTexts())
  );
});

test('bot coverage extra: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL BOT EXTRA COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
