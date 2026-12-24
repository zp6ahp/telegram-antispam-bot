import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('ads suite', async () => {
  const ROOT = pathToFileURL(path.resolve(ROOT_DIR, 'lib') + '/').href;
  for (const k of ['BOT_TOKEN', 'CAS_API_KEY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[k];
  const ads = await import(ROOT + 'ads.js');
  const store = await import(ROOT + 'store.js');
  const inflightAdmin = await import(ROOT + 'ads/inflight-admin.js');
  const sendState = await import(ROOT + 'ads/send-state.js');
  const { processAd } = await import(ROOT + 'ads/process-ad.js');

  let fails = 0;
  const check = (name, cond, extra = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
    if (!cond) fails++;
  };

  // ---- validation ----
  let n = ads.normalizeAdInput({});
  check('validation: empty text -> error code', !n.ok && n.errorCodes.includes('api.ads.textRequired'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({ text: 'hi', photoUrl: 'ftp://x', buttonText: 'Go' });
  check('validation: bad photo/button -> error codes', !n.ok && n.errorCodes.length === 2 && n.errorCodes.includes('api.ads.photoInvalid') && n.errorCodes.includes('api.ads.buttonUrlRequired'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({ text: 'hi', photoUrl: 'https://x/i.jpg', schedule: { type: 'weekly', days: [] } });
  check('validation: weekly without days -> error code', !n.ok && n.errorCodes.includes('api.ads.dayRequired'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({ text: 'hi', schedule: { type: 'interval', intervalHours: 500 } });
  check('validation: interval out of range -> error code', !n.ok && n.errorCodes.includes('api.ads.intervalInvalid'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({ text: 'x'.repeat(4097) });
  check('validation: text > 4096 -> error code', !n.ok && n.errorCodes.includes('api.ads.textTooLong'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({ text: 'x'.repeat(1025), photoUrl: 'https://x/i.jpg' });
  check('validation: photo caption > 1024 -> error code', !n.ok && n.errorCodes.includes('api.ads.captionTooLong'), JSON.stringify(n.errorCodes));
  n = ads.normalizeAdInput({
    name: ' Test ',
    text: ' Hello ',
    photoUrl: 'https://x/i.jpg',
    buttonText: 'Go',
    buttonUrl: 'https://x',
    pin: true,
    deleteAfterMinutes: 5,
    schedule: { type: 'weekly', days: [5, 1, 5, 9], time: '09:30', timezone: 'Europe/Moscow' },
  });
  check('validation: valid normalizes', n.ok && n.fields.name === 'Test' && n.fields.text === 'Hello' && JSON.stringify(n.fields.schedule.days) === '[1,5]' && n.fields.schedule.time === '09:30' && n.fields.schedule.timezone === 'Europe/Moscow' && n.fields.deleteAfterMinutes === 5, JSON.stringify(n.fields));
  n = ads.normalizeAdInput({ text: 'hi', schedule: { type: 'daily', timezone: 'Invalid/Zone', time: '99:99' } });
  check('validation: invalid tz/time fallback', n.ok && n.fields.schedule.timezone === 'UTC' && n.fields.schedule.time === '12:00', JSON.stringify(n.fields.schedule));

  // ---- next run calculation ----
  const utc = (y, m, d, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min, 0);
  let next = ads.computeNextRun({ type: 'daily', time: '12:00', timezone: 'Europe/Moscow' }, utc(2026, 12, 21, 10, 0)); // 13:00 MSK -> today's 12:00 passed
  check('daily MSK: next day 12:00 MSK = 09:00 UTC', next === utc(2026, 12, 22, 9, 0), new Date(next).toISOString());
  next = ads.computeNextRun({ type: 'daily', time: '12:00', timezone: 'Europe/Moscow' }, utc(2026, 12, 21, 8, 0)); // 11:00 MSK -> today 12:00 MSK = 09:00 UTC
  check('daily MSK: same day 12:00 MSK = 09:00 UTC', next === utc(2026, 12, 21, 9, 0), new Date(next).toISOString());
  next = ads.computeNextRun({ type: 'weekly', days: [1], time: '10:00', timezone: 'UTC' }, utc(2026, 12, 23, 12, 0)); // Wed -> next Mon
  const nd = new Date(next);
  check('weekly: next Monday 10:00 UTC', nd.getUTCDay() === 1 && nd.getUTCHours() === 10 && next > utc(2026, 12, 23, 12, 0) && next <= utc(2027, 1, 1), nd.toISOString());
  next = ads.computeNextRun({ type: 'interval', intervalHours: 6 }, 1000);
  check('interval: from + 6h', next === 1000 + 6 * 3600000);
  next = ads.computeNextRun({ type: 'once', runAt: 123456789 }, 1000);
  check('once: runAt', next === 123456789);

  // ---- CRUD ----
  const chatId = '-100777';
  const now = Date.now();
  const ad1 = await ads.createAd(chatId, { ...ads.normalizeAdInput({ name: 'Daily', text: 'Привет', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields });
  check('create daily ad: nextRunAt in future, enabled', ad1.nextRunAt > now && ad1.enabled === true && ad1.sentCount === 0, JSON.stringify(ad1));
  const ad2 = await ads.createAd(chatId, { ...ads.normalizeAdInput({ name: 'Paused', text: 'Пауза', enabled: false, schedule: { type: 'interval', intervalHours: 2 } }).fields });
  check('create paused ad: nextRunAt 0', ad2.nextRunAt === 0 && ad2.enabled === false, JSON.stringify(ad2));
  let list = await ads.getAds(chatId);
  check('list has 2 ads', list.length === 2);
  let upd = await ads.updateAd(chatId, ad2.id, { ...ads.normalizeAdInput({ name: 'Paused', text: 'Пауза', enabled: true, schedule: { type: 'interval', intervalHours: 2 } }).fields });
  check('enable paused -> nextRunAt set ~now+2h', upd.enabled === true && upd.nextRunAt > now + 3600000 && upd.nextRunAt <= Date.now() + 2 * 3600000 + 5000, JSON.stringify(upd));
  const runAt = Date.now() + 60000;
  upd = await ads.updateAd(chatId, ad2.id, { ...ads.normalizeAdInput({ name: 'Once', text: 'Разово', schedule: { type: 'once', runAt } }).fields });
  check('update to once -> nextRunAt = runAt', upd.nextRunAt === runAt && upd.schedule.type === 'once', JSON.stringify(upd));

  // ---- sending / processDueAds ----
  const calls = [];
  const mockApi = {
    sendMessage: async (c, text, options) => { calls.push(['sendMessage', c, text, options]); return { message_id: 500 + calls.length }; },
    sendPhoto: async (c, photo, options) => { calls.push(['sendPhoto', c, photo, options]); return { message_id: 600 + calls.length }; },
    pinChatMessage: async (c, mid, options) => { calls.push(['pinChatMessage', c, mid, options]); return true; },
    deleteMessage: async (c, mid) => { calls.push(['deleteMessage', c, mid]); return true; },
  };

  // due once ad with photo/button/pin/autodelete
  const dueAt = Date.now() - 1000;
  const onceAd = await ads.createAd(chatId, {
    ...ads.normalizeAdInput({
      name: 'Promo',
      text: 'Скидка <b>50%</b>',
      photoUrl: 'https://example.com/banner.jpg',
      buttonText: 'Открыть',
      buttonUrl: 'https://example.com',
      pin: true,
      disableNotification: true,
      deleteAfterMinutes: 10,
      schedule: { type: 'once', runAt: dueAt },
    }).fields,
  });
  calls.length = 0;
  let res = await ads.processDueAds(mockApi);
  check('processDueAds sends due photo ad', res.sent === 1 && calls.some((c) => c[0] === 'sendPhoto' && c[1] === -100777 && c[2] === 'https://example.com/banner.jpg'), JSON.stringify({ res, calls }));
  const photoCall = calls.find((c) => c[0] === 'sendPhoto');
  check('photo caption/options correct', photoCall[3].caption === 'Скидка <b>50%</b>' && photoCall[3].parse_mode === 'HTML' && photoCall[3].disable_notification === true && photoCall[3].reply_markup.inline_keyboard[0][0].url === 'https://example.com', JSON.stringify(photoCall[3]));
  check('pinChatMessage called', calls.some((c) => c[0] === 'pinChatMessage'));
  list = await ads.getAds(chatId);
  let onceAfter = list.find((a) => a.id === onceAd.id);
  check('once ad disabled after send, sentCount 1', onceAfter.enabled === false && onceAfter.nextRunAt === 0 && onceAfter.sentCount === 1 && !onceAfter.lastError, JSON.stringify(onceAfter));
  const delQueue = await store.getJSON('ads:deletions', []);
  check('deletion queued', delQueue.length === 1 && delQueue[0].chatId === -100777);
  calls.length = 0;
  res = await ads.processDueAds(mockApi, { now: Date.now() + 11 * 60000 });
  check('due deletion processed', res.deleted === 1 && calls.some((c) => c[0] === 'deleteMessage' && c[2] === delQueue[0].messageId), JSON.stringify({ res, calls }));

  // recurring ad due -> sent and rescheduled to future
  const recurring = await ads.createAd('-100888', { ...ads.normalizeAdInput({ name: 'Daily', text: 'Ежедневный пост', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields });
  let rlist = await ads.getAds('-100888');
  rlist[0].nextRunAt = Date.now() - 1000;
  await ads.saveAds('-100888', rlist);
  calls.length = 0;
  res = await ads.processDueAds(mockApi);
  rlist = await ads.getAds('-100888');
  check('recurring due sent & rescheduled', res.sent === 1 && rlist[0].enabled === true && rlist[0].nextRunAt > Date.now() && rlist[0].sentCount === 1, JSON.stringify({ res, ad: rlist[0] }));
  check('recurring sent via sendMessage', calls.some((c) => c[0] === 'sendMessage' && c[1] === -100888 && c[2] === 'Ежедневный пост'));

  // failure handling
  const failingApi = { sendMessage: async () => { throw { description: 'Bad Request: chat not found' }; }, sendPhoto: async () => { throw { description: 'Bad Request: chat not found' }; } };
  const failAd = await ads.createAd('-100999', { ...ads.normalizeAdInput({ name: 'Fail', text: 'Тест ошибки', schedule: { type: 'interval', intervalHours: 1 } }).fields });
  let flist = await ads.getAds('-100999');
  flist[0].nextRunAt = Date.now() - 1000;
  await ads.saveAds('-100999', flist);
  res = await ads.processDueAds(failingApi);
  flist = await ads.getAds('-100999');
  check('failed send: lastError set, failed=1, rescheduled', res.failed === 1 && /chat not found/.test(flist[0].lastError) && flist[0].nextRunAt > Date.now() && flist[0].enabled === true, JSON.stringify({ res, ad: flist[0] }));

  // ---- idempotency: saveAds failure after send ----
  const idemApi = {
    sendMessage: async () => ({ message_id: 9100 }),
    sendPhoto: async () => ({ message_id: 9101 }),
    pinChatMessage: async () => true,
    deleteMessage: async () => true,
  };
  {
    const idemChat = '-100556';
    await ads.createAd(idemChat, {
      ...ads.normalizeAdInput({ name: 'OnceIdem', text: 'Once', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    let sendCount = 0;
    const countingApi = { ...idemApi, sendMessage: async () => { sendCount++; return { message_id: 9200 }; } };
    let saveCalls = 0;
    const flakySave = async (chat, list) => {
      saveCalls++;
      if (saveCalls === 2) throw new Error('saveAds boom after send');
      return ads.saveAds(chat, list);
    };
    let idemRes = await ads.processDueAds(countingApi, { saveAdsFn: flakySave });
    let idemList = await ads.getAds(idemChat);
    check('ads idempotency: send once despite final save failure', sendCount === 1 && idemRes.sent === 1 && Boolean(idemList[0]?.inFlight?.idempotencyKey), JSON.stringify({ idemRes, ad: idemList[0] }));
    sendCount = 0;
    idemRes = await ads.processDueAds(countingApi);
    idemList = await ads.getAds(idemChat);
    const idemKeys = await store.kvKeys(`ads:send-result:${idemChat}:*`);
    check('ads idempotency: next run applies persisted result without duplicate', sendCount === 0 && idemRes.recovered === 1 && idemRes.sent === 0 && idemRes.skipped === 0 && idemList[0].enabled === false && idemList[0].nextRunAt === 0 && idemList[0].sentCount === 1 && idemList[0].lastMessageId === 9200 && !idemList[0].inFlight && idemKeys.length === 0, JSON.stringify({ idemRes, ad: idemList[0], idemKeys }));
  }
  {
    const recChat = '-100557';
    const recAd = await ads.createAd(recChat, {
      ...ads.normalizeAdInput({ name: 'RecIdem', text: 'Rec', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields,
    });
    let listRec = await ads.getAds(recChat);
    listRec[0].nextRunAt = Date.now() - 1000;
    await ads.saveAds(recChat, listRec);
    let sendCount = 0;
    const countingApi = { ...idemApi, sendMessage: async () => { sendCount++; return { message_id: 9201 }; } };
    let saveCalls = 0;
    const flakySave = async (chat, list) => {
      saveCalls++;
      if (saveCalls === 2) throw new Error('saveAds boom after send');
      return ads.saveAds(chat, list);
    };
    let recRes = await ads.processDueAds(countingApi, { saveAdsFn: flakySave });
    check('ads idempotency: recurring send happened once', sendCount === 1 && recRes.sent === 1, JSON.stringify(recRes));
    sendCount = 0;
    recRes = await ads.processDueAds(countingApi);
    listRec = await ads.getAds(recChat);
    check('ads idempotency: recurring result recovered, next run rescheduled', sendCount === 0 && recRes.recovered === 1 && recRes.sent === 0 && listRec[0].enabled === true && listRec[0].nextRunAt > Date.now() && listRec[0].sentCount === 1 && !listRec[0].inFlight && listRec[0].id === recAd.id, JSON.stringify({ recRes, ad: listRec[0] }));
  }
  {
    const preChat = '-100558';
    await ads.createAd(preChat, {
      ...ads.normalizeAdInput({ name: 'PreFail', text: 'Pre', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    let sendCount = 0;
    const countingApi = { ...idemApi, sendMessage: async () => { sendCount++; return { message_id: 9202 }; } };
    let saveCalls = 0;
    const failFirstSave = async (chat, list) => {
      saveCalls++;
      if (saveCalls === 1) throw new Error('save before send');
      return ads.saveAds(chat, list);
    };
    await ads.processDueAds(countingApi, { saveAdsFn: failFirstSave });
    check('ads idempotency: pre-send save failure does not send', sendCount === 0);
    const preRes = await ads.processDueAds(countingApi);
    check('ads idempotency: retry sends after pre-send save failure', sendCount === 1 && preRes.sent === 1, JSON.stringify(preRes));
  }
  {
    // Маркер без сохранённого результата (старый формат/сбой записи результата) — дубль не шлём.
    const unknownChat = '-100559';
    await ads.createAd(unknownChat, {
      ...ads.normalizeAdInput({ name: 'Unknown', text: 'Unknown', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    const ulist = await ads.getAds(unknownChat);
    ulist[0].inFlight = { runAt: ulist[0].nextRunAt, startedAt: Date.now() - 5000 };
    await ads.saveAds(unknownChat, ulist);
    let unknownSends = 0;
    const unknownApi = { ...idemApi, sendMessage: async () => { unknownSends++; return { message_id: 9300 }; } };
    const unknownRes = await ads.processDueAds(unknownApi);
    const uAfter = await ads.getAds(unknownChat);
    check('ads idempotency: unknown in-flight marker skips duplicate', unknownSends === 0 && unknownRes.skipped === 1 && unknownRes.sent === 0 && uAfter[0].enabled === false && !uAfter[0].inFlight, JSON.stringify({ unknownRes, ad: uAfter[0] }));
  }
  {
    // Устаревший inFlight без результата (старше TTL) автоматически сбрасывается и пробует отправку снова.
    const staleChat = '-100564';
    await ads.createAd(staleChat, {
      ...ads.normalizeAdInput({ name: 'Stale', text: 'Stale', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    const slist = await ads.getAds(staleChat);
    slist[0].inFlight = { runAt: slist[0].nextRunAt, startedAt: Date.now() - 31 * 60 * 1000 };
    await ads.saveAds(staleChat, slist);
    let staleSends = 0;
    const staleApi = { ...idemApi, sendMessage: async () => { staleSends++; return { message_id: 9650 }; } };
    const staleRes = await ads.processDueAds(staleApi);
    const sAfter = (await ads.getAds(staleChat))[0];
    check('ads runner: stale inFlight retried automatically', staleRes.sent === 1 && staleSends === 1 && sAfter.enabled === false && !sAfter.inFlight, JSON.stringify({ staleRes, ad: sAfter, staleSends }));
  }
  {
    // Ручная отправка: сбой saveAds после отправки не приводит к дублю при повторе.
    const manualChat = '-100560';
    await ads.createAd(manualChat, {
      ...ads.normalizeAdInput({ name: 'ManualIdem', text: 'Manual', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields,
    });
    const mlist = await ads.getAds(manualChat);
    const manualId = mlist[0].id;
    let manualSends = 0;
    const manualApi = { ...idemApi, sendMessage: async () => { manualSends++; return { message_id: 9400 }; } };
    let mSaveCalls = 0;
    const mFlakySave = async (chat, list) => {
      mSaveCalls++;
      if (mSaveCalls === 2) throw new Error('saveAds boom after manual send');
      return ads.saveAds(chat, list);
    };
    let manualErr = null;
    try {
      await ads.sendAdNow(manualApi, manualChat, manualId, { saveAdsFn: mFlakySave });
    } catch (error) {
      manualErr = error;
    }
    check('ads manual idempotency: save failure after send propagated', /manual send/.test(String(manualErr)) && manualSends === 1, String(manualErr));
    const manualRetry = await ads.sendAdNow(manualApi, manualChat, manualId);
    const mAfter = (await ads.getAds(manualChat))[0];
    const mKeys = await store.kvKeys(`ads:send-result:${manualChat}:*`);
    check('ads manual idempotency: retry recovers result without duplicate', manualRetry.ok === true && manualRetry.recovered === true && manualSends === 1 && mAfter.sentCount === 1 && mAfter.lastMessageId === 9400 && !mAfter.manualInFlight && mKeys.length === 0, JSON.stringify({ manualRetry, ad: mAfter, mKeys }));

    // Маркер без результата: ручная отправка не шлёт дубль и просит проверить чат.
    const mlist2 = await ads.getAds(manualChat);
    mlist2[0].manualInFlight = { idempotencyKey: 'unknown-manual', startedAt: Date.now() };
    await ads.saveAds(manualChat, mlist2);
    const pendingRes = await ads.sendAdNow(manualApi, manualChat, manualId);
    check('ads manual idempotency: unknown marker returns pending code', pendingRes.ok === false && pendingRes.pending === true && manualSends === 1 && pendingRes.code === 'api.ads.manualPending', JSON.stringify(pendingRes));

    // Просроченный маркер (старше TTL) сбрасывается автоматически.
    const mlist3 = await ads.getAds(manualChat);
    mlist3[0].manualInFlight = { idempotencyKey: 'stale-manual', startedAt: Date.now() - 11 * 60 * 1000 };
    await ads.saveAds(manualChat, mlist3);
    const staleRes = await ads.sendAdNow(manualApi, manualChat, manualId);
    check('ads manual idempotency: stale marker allows resend', staleRes.ok === true && manualSends === 2 && !(await ads.getAds(manualChat))[0].manualInFlight, JSON.stringify(staleRes));

    // Принудительный сброс свежего маркера через force.
    const mlist4 = await ads.getAds(manualChat);
    mlist4[0].manualInFlight = { idempotencyKey: 'fresh-manual', startedAt: Date.now() };
    await ads.saveAds(manualChat, mlist4);
    const forcedRes = await ads.sendAdNow(manualApi, manualChat, manualId, { force: true });
    check('ads manual idempotency: force clears fresh marker', forcedRes.ok === true && manualSends === 3 && !(await ads.getAds(manualChat))[0].manualInFlight, JSON.stringify(forcedRes));

    // Синхронное исключение Telegram API не выходит наружу из sendAdNow.
    const syncApi = { ...manualApi, sendMessage: () => { throw new Error('sync boom'); } };
    const syncRes = await ads.sendAdNow(syncApi, manualChat, manualId);
    check('ads manual: sync Telegram throw handled', syncRes.ok === false && /sync boom/.test(syncRes.error || '') && !(await ads.getAds(manualChat))[0].manualInFlight, JSON.stringify(syncRes));
  }

  // ---- runner: несколько чатов, ошибка одного не мешает другому ----
  {
    const goodChat = '-100561';
    const badChat = '-100562';
    await ads.createAd(goodChat, {
      ...ads.normalizeAdInput({ name: 'GoodMulti', text: 'Good', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    await ads.createAd(badChat, {
      ...ads.normalizeAdInput({ name: 'BadMulti', text: 'Bad', schedule: { type: 'once', runAt: Date.now() - 1000 } }).fields,
    });
    let goodSends = 0;
    let badSends = 0;
    const multiApi = {
      ...idemApi,
      sendMessage: async (c) => {
        if (Number(c) === Number(goodChat)) goodSends++;
        if (Number(c) === Number(badChat)) badSends++;
        return { message_id: 9600 + goodSends + badSends };
      },
    };
    const multiSave = async (chat, list) => {
      if (String(chat) === badChat) throw new Error('bad chat save');
      return ads.saveAds(chat, list);
    };
    const multiRes = await ads.processDueAds(multiApi, { saveAdsFn: multiSave });
    check('ads runner: failing chat isolated from good chat', multiRes.sent === 1 && goodSends === 1 && badSends === 0, JSON.stringify({ multiRes, goodSends, badSends }));
  }

  // ---- inflight-admin: список и сброс зависших маркеров ----
  {
    const inflightChat = '-100563';
    const created = await ads.createAd(inflightChat, {
      ...ads.normalizeAdInput({ name: 'Stuck', text: 'Stuck', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields,
    });
    const list = await ads.getAds(inflightChat);
    list[0].inFlight = { startedAt: 111, idempotencyKey: 'key-cron' };
    list[0].manualInFlight = { startedAt: 222, idempotencyKey: 'key-manual' };
    await ads.saveAds(inflightChat, list);
    const items = await inflightAdmin.listInflightAds({ chatId: inflightChat });
    check('inflight-admin: lists cron/manual markers', items.length === 1 && items[0].adId === created.id && items[0].kind === 'cron' && items[0].hasResult === false, JSON.stringify(items));
    const cleared = await inflightAdmin.clearAdInflight(inflightChat, created.id);
    const after = (await ads.getAds(inflightChat))[0];
    check('inflight-admin: clears markers', cleared.ok === true && cleared.cleared === true && !after.inFlight && !after.manualInFlight, JSON.stringify({ cleared, after }));
    const missing = await inflightAdmin.clearAdInflight(inflightChat, 'missing-id');
    check('inflight-admin: missing post returns code', missing.ok === false && missing.code === 'api.postNotFound' && !missing.error, JSON.stringify(missing));
  }

  // ---- фоновая очистка/восстановление manualInFlight в cron ----
  {
    const manualCronChat = '-100565';
    const ad = await ads.createAd(manualCronChat, {
      ...ads.normalizeAdInput({ name: 'ManualCron', text: 'ManualCron', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }).fields,
    });
    let sends = 0;
    const cronApi = { ...idemApi, sendMessage: async (chatId) => { if (Number(chatId) === Number(manualCronChat)) sends++; return { message_id: 9900 }; } };

    // Свежий маркер без результата не сбрасывается и не отправляется.
    const list1 = await ads.getAds(manualCronChat);
    list1[0].manualInFlight = { idempotencyKey: 'fresh-manual-cron', startedAt: Date.now() };
    await ads.saveAds(manualCronChat, list1);
    await ads.processDueAds(cronApi);
    const afterFresh = (await ads.getAds(manualCronChat))[0];
    check('ads cron cleanup: fresh manual marker kept', Boolean(afterFresh.manualInFlight) && sends === 0, JSON.stringify(afterFresh));

    // Устаревший маркер без результата сбрасывается по TTL.
    const list2 = await ads.getAds(manualCronChat);
    list2[0].manualInFlight = { idempotencyKey: 'stale-manual-cron', startedAt: Date.now() - 11 * 60 * 1000 };
    await ads.saveAds(manualCronChat, list2);
    await ads.processDueAds(cronApi);
    const afterStale = (await ads.getAds(manualCronChat))[0];
    check('ads cron cleanup: stale manual marker cleared by TTL', !afterStale.manualInFlight && sends === 0, JSON.stringify(afterStale));

    // Маркер с сохранённым результатом восстанавливается фоном.
    const list3 = await ads.getAds(manualCronChat);
    list3[0].manualInFlight = { idempotencyKey: 'result-manual-cron', startedAt: Date.now() - 1000 };
    await ads.saveAds(manualCronChat, list3);
    await sendState.saveSendResult(manualCronChat, ad.id, 'result-manual-cron', { ok: true, messageId: 9800, finishedAt: Date.now() });
    await ads.processDueAds(cronApi);
    const afterResult = (await ads.getAds(manualCronChat))[0];
    const manualKeys = await store.kvKeys(`ads:send-result:${manualCronChat}:*`);
    check('ads cron cleanup: manual result recovered without resend', !afterResult.manualInFlight && afterResult.sentCount === 1 && afterResult.lastMessageId === 9800 && manualKeys.length === 0 && sends === 0, JSON.stringify({ afterResult, manualKeys, sends }));
  }

  // ---- processAd: прямые unit-тесты всех исходов ----
  {
    const directChat = '-100570';
    const now = Date.now();
    const baseAd = (overrides = {}) => ({
      id: 'ad-direct',
      enabled: true,
      nextRunAt: now - 1000,
      schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
      sentCount: 0,
      retryCount: 0,
      lastError: '',
      ...overrides,
    });
    const makeArgs = (ad, api, extra = {}) => ({
      api,
      chatIdStr: directChat,
      chatId: Number(directChat),
      ad,
      ads: [ad],
      now,
      saveAdsFn: async () => {},
      refreshLock: async () => {},
      resultKeys: [],
      ...extra,
    });

    let ad = baseAd({ enabled: false });
    let res = await processAd(makeArgs(ad, idemApi));
    check('processAd: disabled returns null', res === null, String(res));

    ad = baseAd({ id: 'ad-future', nextRunAt: now + 60000 });
    res = await processAd(makeArgs(ad, idemApi));
    check('processAd: not due returns null', res === null, String(res));

    ad = baseAd({ id: 'ad-sent' });
    const sentArgs = makeArgs(ad, { sendMessage: async () => ({ message_id: 7100 }) });
    res = await processAd(sentArgs);
    check('processAd: sent outcome', res === 'sent' && ad.sentCount === 1 && !ad.inFlight && sentArgs.resultKeys.length === 1, JSON.stringify({ res, ad, keys: sentArgs.resultKeys }));

    ad = baseAd({ id: 'ad-failed' });
    res = await processAd(makeArgs(ad, { sendMessage: async () => { throw new Error('api down'); } }));
    check('processAd: failed outcome', res === 'failed' && ad.retryCount === 1 && /api down/.test(ad.lastError || '') && !ad.inFlight, JSON.stringify({ res, ad }));

    ad = baseAd({ id: 'ad-skip', inFlight: { startedAt: now - 1000, idempotencyKey: 'fresh-key' } });
    res = await processAd(makeArgs(ad, idemApi));
    check('processAd: skipped outcome for fresh unknown inFlight', res === 'skipped' && !ad.inFlight && ad.nextRunAt > now, JSON.stringify({ res, ad }));

    ad = baseAd({ id: 'ad-rec', inFlight: { startedAt: now - 1000, idempotencyKey: 'rec-key' } });
    await sendState.saveSendResult(directChat, 'ad-rec', 'rec-key', { ok: true, messageId: 777, finishedAt: now });
    const recArgs = makeArgs(ad, idemApi);
    res = await processAd(recArgs);
    check('processAd: recovered outcome applies persisted result', res === 'recovered' && ad.sentCount === 1 && ad.lastMessageId === 777 && !ad.inFlight && recArgs.resultKeys.some((k) => k.key === 'rec-key'), JSON.stringify({ res, ad, keys: recArgs.resultKeys }));

    // Уборка созданных send-result ключей
    for (const k of await store.kvKeys(`ads:send-result:${directChat}:*`)) await store.kvDel(k);
  }

  // manual send now
  calls.length = 0;
  const manual = await ads.sendAdNow(mockApi, '-100888', recurring.id);
  rlist = await ads.getAds('-100888');
  check('sendAdNow works, increments sentCount', manual.ok === true && rlist[0].sentCount === 2 && calls.some((c) => c[0] === 'sendMessage'), JSON.stringify({ manual, calls }));

  // lock prevents parallel run
  await store.kvSet('ads:lock', '1', 55);
  res = await ads.processDueAds(mockApi);
  check('lock prevents parallel processing', res.locked === true && res.sent === 0, JSON.stringify(res));
  await store.kvDel('ads:lock');

  // delete
  const delOk = await ads.deleteAd(chatId, onceAd.id);
  check('deleteAd removes ad', delOk === true && !(await ads.getAds(chatId)).some((a) => a.id === onceAd.id));
  check('deleteAd missing returns false', (await ads.deleteAd(chatId, 'nope')) === false);

  console.log(fails ? `\n${fails} FAILED` : '\nALL ADS TESTS PASSED');
    assert.equal(fails, 0, `${fails} checks failed`);});
