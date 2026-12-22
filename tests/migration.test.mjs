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

  // Сбой на этапе removeChat: старые ключи и per-user ключи восстанавливаются,
  // частично созданные ключи нового чата удаляются.
  const oldId2 = -8710;
  const newId2 = -8711;
  await chatdata.saveChatInfo({ id: oldId2, title: 'Old2', type: 'group' }, { active: true });
  await chatdata.saveSettings(oldId2, { rules: { text: 'old2 rules' } });
  await store.setJSON(`trust:${oldId2}:777`, { count: 2, trusted: false });
  await store.setJSON(`ads:${oldId2}`, [{ id: 'ad2', chatId: oldId2 }]);
  await store.setAdd(ADS_CHATS_KEY, String(oldId2));
  let removeErr = null;
  try {
    await chatdata.migrateChatData(
      oldId2,
      newId2,
      { title: 'New2', type: 'supergroup' },
      {
        removeChatFn: async (id) => {
          await store.kvDel(`chat:info:${id}`, `chat:settings:${id}`, `trust:${id}:777`);
          throw new Error('removeChat boom');
        },
      }
    );
  } catch (error) {
    removeErr = error;
  }
  check('migration: removeChat failure propagated', /removeChat boom/.test(String(removeErr)));
  check('migration: old info restored after removeChat failure', (await chatdata.getChatInfo(oldId2))?.title === 'Old2');
  check('migration: old settings restored after removeChat failure', (await chatdata.getSettings(oldId2)).rules.text === 'old2 rules');
  check('migration: per-user key restored after removeChat failure', (await store.getJSON(`trust:${oldId2}:777`, null))?.count === 2);
  check('migration: new keys removed after removeChat failure', (await chatdata.getChatInfo(newId2)) === null && (await store.getJSON(`trust:${newId2}:777`, null)) === null && (await store.getJSON(`ads:${newId2}`, null)) === null);
  check('migration: old ads restored after removeChat failure', (await store.getJSON(`ads:${oldId2}`, null))?.length === 1);
  check('migration: old chat remains in ads:chats', (await store.setMembers(ADS_CHATS_KEY)).includes(String(oldId2)) && !(await store.setMembers(ADS_CHATS_KEY)).includes(String(newId2)));
  check('migration: failure marker saved', Boolean((await store.getJSON(`chat:migration:${oldId2}`, null))?.error));

  console.log(fails ? `\n${fails} FAILED` : '\nALL MIGRATION TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
