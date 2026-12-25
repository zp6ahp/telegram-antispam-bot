import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const ads = await import(lib('ads.js'));
const { listInflightAds, clearAdInflight } = await import(lib('ads/inflight-admin.js'));
const { saveSendResult, getSendResult } = await import(lib('ads/send-state.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('inflight-admin branches: all-chat scan, send result, manual marker and clear without markers', async () => {
  const chatId = '-9950';
  const base = ads.normalizeAdInput({
    name: '', text: 'Inflight post',
    schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
  }).fields;
  const adCron = await ads.createAd(chatId, { ...base, name: '' });
  const adManual = await ads.createAd(chatId, { ...base, name: 'Manual name' });
  const adIdle = await ads.createAd(chatId, { ...base, name: 'Idle' });

  const list = await ads.getAds(chatId);
  const cron = list.find((a) => a.id === adCron.id);
  cron.inFlight = { startedAt: 100, idempotencyKey: 'cron-key' };
  const manual = list.find((a) => a.id === adManual.id);
  manual.manualInFlight = { startedAt: 200, idempotencyKey: '' };
  await ads.saveAds(chatId, list);
  await saveSendResult(chatId, adCron.id, 'cron-key', { ok: true, finishedAt: 150, messageId: 77 });

  const all = await listInflightAds();
  const cronItem = all.find((i) => i.chatId === chatId && i.adId === adCron.id);
  const manualItem = all.find((i) => i.chatId === chatId && i.adId === adManual.id);
  check(
    'inflight-admin: scans all chats, cron with result, manual without result, skips idle',
    Boolean(cronItem) && cronItem.kind === 'cron' && cronItem.hasResult === true &&
      cronItem.resultOk === true && cronItem.messageId === 77 && cronItem.name.length > 0 &&
      Boolean(manualItem) && manualItem.kind === 'manual' && manualItem.hasResult === false &&
      !all.some((i) => i.adId === adIdle.id && i.chatId === chatId),
    JSON.stringify(all)
  );

  const onlyChat = await listInflightAds({ chatId: -9950 });
  check(
    'inflight-admin: filters by chatId',
    onlyChat.length === 2 && onlyChat.every((i) => i.chatId === chatId),
    JSON.stringify(onlyChat)
  );

  const cleared = await clearAdInflight(chatId, adCron.id);
  check(
    'inflight-admin: clears cron marker and its persisted send result',
    cleared.ok === true && cleared.cleared === true &&
      (await getSendResult(chatId, adCron.id, 'cron-key')) === null,
    JSON.stringify(cleared)
  );

  const clearedIdle = await clearAdInflight(chatId, adIdle.id);
  check(
    'inflight-admin: clearing an idle post reports cleared=false',
    clearedIdle.ok === true && clearedIdle.cleared === false,
    JSON.stringify(clearedIdle)
  );

  // getSendResult с ошибкой чтения: маркер с ключом остаётся с hasResult=false.
  await store.kvDel(`ads:send-result:${chatId}:${adManual.id}`);
  const list2 = await ads.getAds(chatId);
  list2.find((a) => a.id === adManual.id).manualInFlight = { startedAt: 300, idempotencyKey: 'missing-key' };
  await ads.saveAds(chatId, list2);
  const after = await listInflightAds({ chatId });
  check(
    'inflight-admin: marker with unknown result key hasResult=false',
    after.find((i) => i.adId === adManual.id)?.hasResult === false,
    JSON.stringify(after)
  );
});

test('inflight-admin coverage: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL INFLIGHT ADMIN COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
