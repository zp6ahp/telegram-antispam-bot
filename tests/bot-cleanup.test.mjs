import test from 'node:test';
import { createChecker } from './ui-interactive-helpers.mjs';

const { check, assertDone } = createChecker();
const store = await import('../lib/store.js');
const { sanitizeSettings } = await import('../lib/settings/sanitize-settings.js');
const { mergeSettings } = await import('../lib/settings/merge.js');
const { saveSettings } = await import('../lib/settings-store.js');
const { scheduleBotMessageCleanup, botCleanupDelayMs } = await import('../lib/bot-cleanup.js');
const { processBotMessageDeletions } = await import('../lib/bot-cleanup.js');
const { BOT_DELETIONS_KEY } = await import('../lib/deletion-queue.js');
const { sendWelcome } = await import('../lib/welcome.js');
const { replyHtml } = await import('../lib/bot/helpers/replies.js');

const QUEUE_KEY = BOT_DELETIONS_KEY;
const cleanupSettings = (botCleanup) => sanitizeSettings({ botCleanup });

test('botCleanup settings: defaults, validation, merge', () => {
  const def = sanitizeSettings({});
  check('botCleanup: default disabled join 60 min', def.botCleanup.enabled === false && def.botCleanup.minutes === 60 && def.botCleanup.scope === 'join');
  const on = sanitizeSettings({ botCleanup: { enabled: 'on', minutes: 5, scope: 'all' } });
  check('botCleanup: parse enabled/scope/minutes', on.botCleanup.enabled === true && on.botCleanup.minutes === 5 && on.botCleanup.scope === 'all');
  const clamped = sanitizeSettings({ botCleanup: { enabled: true, minutes: 0, scope: 'bad' } });
  check('botCleanup: clamp minutes and fallback scope', clamped.botCleanup.minutes === 1 && clamped.botCleanup.scope === 'join');
  const huge = sanitizeSettings({ botCleanup: { minutes: 999999 } });
  check('botCleanup: max minutes 10080', huge.botCleanup.minutes === 10080);
  const merged = mergeSettings({ botCleanup: { enabled: true, scope: 'all', minutes: 10 } }, { botCleanup: { minutes: 20 } });
  check('botCleanup: merge preserves other fields', merged.botCleanup.enabled === true && merged.botCleanup.scope === 'all' && merged.botCleanup.minutes === 20);
  assertDone();
});

test('botCleanup delay: enabled/scope/source matrix', () => {
  const off = cleanupSettings({ enabled: false, minutes: 10, scope: 'all' });
  check('delay: disabled -> 0', botCleanupDelayMs(off, 'join') === 0 && botCleanupDelayMs(off, 'general') === 0);
  const joinOnly = cleanupSettings({ enabled: true, minutes: 10, scope: 'join' });
  check('delay: join scope applies to join only', botCleanupDelayMs(joinOnly, 'join') === 600000 && botCleanupDelayMs(joinOnly, 'general') === 0);
  const all = cleanupSettings({ enabled: true, minutes: 2, scope: 'all' });
  check('delay: all scope applies everywhere', botCleanupDelayMs(all, 'general') === 120000 && botCleanupDelayMs(all, 'join') === 120000);
  check('delay: null settings -> 0', botCleanupDelayMs(null, 'join') === 0);
  assertDone();
});

test('scheduleBotMessageCleanup: queue, filters and settings lookup', async () => {
  await store.kvDel(QUEUE_KEY);
  const fiveMin = cleanupSettings({ enabled: true, minutes: 5, scope: 'join' });
  const allTwo = cleanupSettings({ enabled: true, minutes: 2, scope: 'all' });

  check('schedule: join message scheduled', (await scheduleBotMessageCleanup({ chatId: -1001, messageId: 50, settings: fiveMin, source: 'join', now: 1000 })) === true);
  let queue = await store.getJSON(QUEUE_KEY, []);
  check('schedule: queue entry with deleteAt', queue.length === 1 && queue[0].chatId === -1001 && queue[0].messageId === 50 && queue[0].deleteAt === 1000 + 5 * 60000, JSON.stringify(queue));

  check('schedule: general source skipped in join scope', (await scheduleBotMessageCleanup({ chatId: -1001, messageId: 51, settings: fiveMin, source: 'general', now: 1000 })) === false);

  check('schedule: general message scheduled in all scope', (await scheduleBotMessageCleanup({ chatId: -1002, messageId: 52, settings: allTwo, source: 'general', now: 2000 })) === true);
  check('schedule: private chat skipped', (await scheduleBotMessageCleanup({ chatId: 777, messageId: 53, settings: allTwo, source: 'general', now: 2000 })) === false);
  check('schedule: invalid messageId skipped', (await scheduleBotMessageCleanup({ chatId: -1002, messageId: 0, settings: allTwo })) === false && (await scheduleBotMessageCleanup({ chatId: -1002, messageId: null, settings: allTwo })) === false);

  await saveSettings(-1003, { botCleanup: { enabled: true, minutes: 1, scope: 'join' } });
  check('schedule: resolves settings from store when omitted', (await scheduleBotMessageCleanup({ chatId: -1003, messageId: 60, source: 'join', now: 3000 })) === true);

  queue = await store.getJSON(QUEUE_KEY, []);
  check('schedule: three queue entries total', queue.length === 3 && queue.some((e) => e.messageId === 52 && e.deleteAt === 2000 + 2 * 60000) && queue.some((e) => e.messageId === 60 && e.deleteAt === 3000 + 60000), JSON.stringify(queue));

  await store.kvDel(QUEUE_KEY, 'chat:settings:-1003');
  assertDone();
});

test('welcome and replyHtml schedule cleanup for group chats', async () => {
  await store.kvDel(QUEUE_KEY);
  const calls = [];
  const api = {
    sendMessage: async (chatId, text, options) => {
      calls.push({ chatId, text, options });
      return { message_id: 700 + calls.length };
    },
  };
  const user = { id: 42, is_bot: false, first_name: 'Alice' };
  const chat = { id: -1010, type: 'supergroup', title: 'Group' };
  const joinSettings = cleanupSettings({ enabled: true, minutes: 3, scope: 'join' });
  await sendWelcome({ api, chat, chatId: chat.id, user, settings: joinSettings, replyTo: 10 });
  let queue = await store.getJSON(QUEUE_KEY, []);
  check('welcome: scheduled for join scope', calls.length === 1 && queue.length === 1 && queue[0].messageId === 701 && queue[0].deleteAt >= Date.now() + 2 * 60000, JSON.stringify(queue));

  await store.kvDel(QUEUE_KEY);
  await store.setJSON(`chat:settings:${chat.id}`, cleanupSettings({ enabled: true, minutes: 1, scope: 'join' }));
  const ctx = {
    api,
    chat,
    msg: { message_id: 11, chat, from: user, text: 'cmd' },
    from: user,
  };
  await replyHtml(ctx, '<b>reply</b>');
  queue = await store.getJSON(QUEUE_KEY, []);
  check('replyHtml: join scope does not schedule command reply', queue.length === 0 && calls.length === 2);

  await store.setJSON(`chat:settings:${chat.id}`, cleanupSettings({ enabled: true, minutes: 2, scope: 'all' }));
  await replyHtml(ctx, '<b>reply 2</b>');
  queue = await store.getJSON(QUEUE_KEY, []);
  check('replyHtml: all scope schedules command reply', queue.length === 1 && queue[0].messageId === 703, JSON.stringify(queue));

  await store.setJSON(`chat:settings:${chat.id}`, cleanupSettings({ enabled: false }));
  await replyHtml(ctx, '<b>reply 3</b>');
  queue = await store.getJSON(QUEUE_KEY, []);
  check('replyHtml: disabled cleanup does not schedule', queue.length === 1);

  const privateCtx = { ...ctx, chat: { id: 55, type: 'private' } };
  await store.setJSON(`chat:settings:${chat.id}`, cleanupSettings({ enabled: true, minutes: 2, scope: 'all' }));
  await replyHtml(privateCtx, 'private reply');
  check('replyHtml: private chat reply is not queued', (await store.getJSON(QUEUE_KEY, [])).length === 1);

  await store.kvDel(QUEUE_KEY, `chat:settings:${chat.id}`);
  assertDone();
});

test('processDeletions: deletes due bot messages only when time comes', async () => {
  await store.kvDel(QUEUE_KEY);
  const { createDeletionQueue, BOT_DELETIONS_LOCK_KEY } = await import('../lib/deletion-queue.js');
  const q = createDeletionQueue({ key: BOT_DELETIONS_KEY, lockKey: BOT_DELETIONS_LOCK_KEY });
  await q.enqueue(-1020, 901, 5000);
  await q.enqueue(-1021, 902, 9000);
  const deleted = [];
  const api = {
    deleteMessage: async (chatId, messageId) => {
      deleted.push([chatId, messageId]);
      return true;
    },
  };
  const none = await processBotMessageDeletions(api, 4000);
  check('processDeletions: nothing due yet', none === 0 && deleted.length === 0 && (await store.getJSON(QUEUE_KEY, [])).length === 2);
  const first = await processBotMessageDeletions(api, 6000);
  let queue = await store.getJSON(QUEUE_KEY, []);
  check('processDeletions: deletes due message and keeps future one', first === 1 && deleted.length === 1 && deleted[0][0] === -1020 && deleted[0][1] === 901 && queue.length === 1 && queue[0].messageId === 902);
  const second = await processBotMessageDeletions(api, 100000);
  queue = await store.getJSON(QUEUE_KEY, null);
  check('processDeletions: deletes remaining and clears queue', second === 1 && deleted.length === 2 && queue === null);
  assertDone();
});

test('bot and ads deletion queues are independent; chat remove/migrate keep bot queue in sync', async () => {
  const { adsDeletionQueue } = await import('../lib/ads/deletions.js');
  const { queueDeletion } = await import('../lib/ads/deletions.js');
  const { saveChatInfo } = await import('../lib/chatdata/info.js');
  const { removeChat } = await import('../lib/chatdata/remove.js');
  const { migrateChatData } = await import('../lib/chatdata/migrate.js');
  const { BOT_DELETIONS_KEY } = await import('../lib/deletion-queue.js');
  await store.kvDel('ads:deletions', BOT_DELETIONS_KEY);

  await queueDeletion(-2001, 11, 5000);
  await scheduleBotMessageCleanup({
    chatId: -2001,
    messageId: 22,
    settings: cleanupSettings({ enabled: true, minutes: 1, scope: 'all' }),
    source: 'join',
    now: 0,
  });
  check('separate queues: ads kept in ads:deletions', (await store.getJSON('ads:deletions', [])).length === 1);
  check('separate queues: bot entry stored in bot:deletions', (await store.getJSON(BOT_DELETIONS_KEY, [])).length === 1);

  const deleteCalls = [];
  const api = { deleteMessage: async (chatId, messageId) => { deleteCalls.push([chatId, messageId]); return true; } };
  await processBotMessageDeletions(api, 100000);
  check('separate queues: bot sweep leaves ads queue untouched', deleteCalls.length === 1 && deleteCalls[0][1] === 22 && (await store.getJSON('ads:deletions', [])).length === 1);
  await adsDeletionQueue.process(api, 100000);
  check('separate queues: ads sweep drains ads queue', deleteCalls.length === 2 && deleteCalls[1][1] === 11 && (await store.getJSON('ads:deletions', null)) === null);

  // removeChat removes bot cleanup entries for that chat
  const removeChatId = -2002;
  await scheduleBotMessageCleanup({ chatId: removeChatId, messageId: 33, settings: cleanupSettings({ enabled: true, minutes: 5, scope: 'join' }), source: 'join', now: 0 });
  await removeChat(removeChatId, { releaseCaptchaUsers: false });
  check('removeChat: bot cleanup queue entry removed', (await store.getJSON(BOT_DELETIONS_KEY, [])).length === 0);

  // migration moves bot cleanup entries to the new chat id
  const oldId = -2003;
  const newId = -2004;
  await saveChatInfo({ id: oldId, title: 'Old', type: 'group' }, { active: true });
  await scheduleBotMessageCleanup({ chatId: oldId, messageId: 44, settings: cleanupSettings({ enabled: true, minutes: 5, scope: 'join' }), source: 'join', now: 0 });
  await migrateChatData(oldId, newId, { title: 'New', type: 'supergroup' });
  const migratedQueue = await store.getJSON(BOT_DELETIONS_KEY, []);
  check('migration: bot cleanup entry moved to new chat id', migratedQueue.length === 1 && migratedQueue[0].chatId === newId && migratedQueue[0].messageId === 44, JSON.stringify(migratedQueue));

  await store.kvDel(BOT_DELETIONS_KEY, `chat:info:${newId}`, `chat:settings:${newId}`, 'ads:deletions');
  assertDone();
});
