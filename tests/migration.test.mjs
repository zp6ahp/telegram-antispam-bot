import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

const store = await import(lib('store.js'));
const chatdata = await import(lib('chatdata.js'));
const { ADS_CHATS_KEY } = await import(lib('ads/keys.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('migration partial failure and retry', async () => {
  const oldId = -8700;
  const newId = -8701;
  await chatdata.saveChatInfo({ id: oldId, title: 'Old', type: 'group' }, { active: true });
  await chatdata.saveSettings(oldId, { rules: { text: 'migrate rules' } });
  await chatdata.bumpStats(oldId, { messages: 3 });
  await chatdata.addLog(oldId, { type: 'delete', reason: 'm' });
  await store.setJSON(`trust:${oldId}:555`, { count: 1, trusted: false });
  await store.setJSON(`ads:${oldId}`, [{ id: 'ad1', chatId: oldId }]);
  await store.setAdd(ADS_CHATS_KEY, String(oldId));
  await store.setJSON('ads:deletions', [{ chatId: oldId, messageId: 1, deleteAt: 1 }]);

  // Блокируем очередь удалений, чтобы миграция упала после переноса per-user ключей.
  await store.kvSet('lock:ads:deletions', 'held', 30);
  let migErr = null;
  try {
    await chatdata.migrateChatData(oldId, newId, { title: 'New', type: 'supergroup' });
  } catch (error) {
    migErr = error;
  }
  await store.kvDel('lock:ads:deletions');

  check('migration: failure propagated', migErr?.code === 'LOCK_TIMEOUT', String(migErr));
  const marker = await store.getJSON(`chat:migration:${oldId}`, null);
  check('migration: failure marker saved', marker && marker.to === String(newId) && Boolean(marker.error), JSON.stringify(marker));
  check('migration: per-user key rolled back to old chat', (await store.getJSON(`trust:${oldId}:555`, null))?.count === 1);
  check('migration: new per-user key removed by rollback', (await store.getJSON(`trust:${newId}:555`, null)) === null);
  check('migration: old chat info kept', (await chatdata.getChatInfo(oldId))?.id === oldId);

  // Повтор после снятия блокировки должен завершиться успешно.
  await chatdata.migrateChatData(oldId, newId, { title: 'New', type: 'supergroup' });
  check('migration: retry succeeds, marker removed', (await store.kvGet(`chat:migration:${oldId}`)) === null);
  check('migration: new chat data present', (await chatdata.getChatInfo(newId))?.title === 'New' && (await chatdata.getSettings(newId)).rules.text === 'migrate rules');
  check('migration: per-user key moved on retry', (await store.getJSON(`trust:${newId}:555`, null))?.count === 1 && (await store.kvGet(`trust:${oldId}:555`)) === null);
  check('migration: old chat removed on retry', (await chatdata.getChatInfo(oldId)) === null);

  console.log(fails ? `\n${fails} FAILED` : '\nALL MIGRATION TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
