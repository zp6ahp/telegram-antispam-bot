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
  check('migration: retry succeeds, marker removed', (await store.kvGet(`chat:migration:${oldId}`)) === null && (await store.kvGet(`chat:migration-snapshot:${oldId}`)) === null);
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

  // Прямой тест отката: первая попытка kvRename падает, повтор succeeds.
  const { rollbackMigration } = await import(lib('chatdata/migration-rollback.js'));
  {
    const state = new Map([
      ['trust:-8801:1', 'new-value'],
      ['chat:info:-8801', 'new-info'],
      ['chat:info:-8800', 'old-info'],
    ]);
    const calls = [];
    let renameCalls = 0;
    const ops = {
      kvRename: async (from, to) => {
        renameCalls++;
        calls.push(['kvRename', from, to]);
        if (renameCalls === 1) throw new Error('transient rename');
        const v = state.get(from);
        state.delete(from);
        state.set(to, v);
        return true;
      },
      kvDel: async (key) => {
        calls.push(['kvDel', key]);
        return state.delete(key) ? 1 : 0;
      },
      setJSON: async (key, value) => {
        calls.push(['setJSON', key]);
        state.set(key, value);
      },
      setAdd: async (key, member) => {
        calls.push(['setAdd', key, member]);
      },
      setRemove: async (key, member) => {
        calls.push(['setRemove', key, member]);
      },
    };
    const report = await rollbackMigration(
      {
        oldId: '-8800',
        newId: '-8801',
        old: { info: { id: -8800, title: 'Old' }, settings: null, stats: null, logs: null, captchas: null, ads: null, adDeletions: null },
        newKeys: { info: 'chat:info:-8801', settings: 'chat:settings:-8801' },
        newBefore: { info: null, settings: null },
        chatsBefore: ['-8800'],
        adsChatsBefore: [],
        movedKeys: [{ from: 'trust:-8800:1', to: 'trust:-8801:1' }],
      },
      { ops, retries: 1 }
    );
    check('rollback: retries transient failure and succeeds', report.ok === true && renameCalls === 2 && state.get('trust:-8800:1') === 'new-value' && !state.has('trust:-8801:1'), JSON.stringify({ report, renameCalls }));
    check('rollback: restores old info and removes new keys', state.get('chat:info:-8800')?.title === 'Old' && !state.has('chat:info:-8801') && !state.has('chat:settings:-8801'), JSON.stringify([...state.entries()]));
    check('rollback: restores membership sets', calls.some((c) => c[0] === 'setAdd' && c[1] === 'chats' && c[2] === '-8800') && calls.some((c) => c[0] === 'setRemove' && c[1] === 'chats' && c[2] === '-8801'), JSON.stringify(calls));
    check('rollback: removes ad deletions when absent before', calls.some((c) => c[0] === 'kvDel' && c[1] === 'ads:deletions'), JSON.stringify(calls));
  }
  {
    const calls = [];
    const ops = {
      kvRename: async () => true,
      kvDel: async () => 1,
      setJSON: async (key) => {
        calls.push(['setJSON', key]);
        if (key === 'chat:info:-8802') throw new Error('disk full');
      },
      setAdd: async () => 1,
      setRemove: async () => 1,
    };
    const report = await rollbackMigration(
      {
        oldId: '-8802',
        newId: '-8803',
        old: { info: { id: -8802 }, settings: { enabled: true }, stats: null, logs: null, captchas: null, ads: null, adDeletions: null },
        newKeys: { info: 'chat:info:-8803' },
        newBefore: { info: null },
        chatsBefore: [],
        adsChatsBefore: [],
        movedKeys: [],
      },
      { ops, retries: 1 }
    );
    const err = report.errors.find((e) => e.target === 'chat:info:-8802');
    check('rollback: permanent failure reported with attempts', report.ok === false && err?.attempts === 2 && /disk full/.test(err.error), JSON.stringify(report));
    check('rollback: continues restoring other keys after failure', calls.some((c) => c[1] === 'chat:settings:-8802'), JSON.stringify(calls));
  }

  // Сбой самого отката при миграции: подробный отчёт сохраняется в маркере.
  {
    const oldId3 = -8804;
    const newId3 = -8805;
    await chatdata.saveChatInfo({ id: oldId3, title: 'Old3', type: 'group' }, { active: true });
    let err3 = null;
    try {
      await chatdata.migrateChatData(
        oldId3,
        newId3,
        { title: 'New3', type: 'supergroup' },
        {
          removeChatFn: async () => {
            throw new Error('removeChat boom 3');
          },
          rollbackFn: async () => ({
            ok: false,
            errors: [{ operation: 'setJSON', target: `chat:info:${oldId3}`, attempts: 2, error: 'disk full' }],
          }),
        }
      );
    } catch (error) {
      err3 = error;
    }
    const marker3 = await store.getJSON(`chat:migration:${oldId3}`, null);
    check('migration: rollback failure propagated', /removeChat boom 3/.test(String(err3)));
    check('migration: marker reports incomplete rollback with details', marker3?.rollbackIncomplete === true && marker3?.rollback?.ok === false && marker3?.rollback?.errors?.[0]?.error === 'disk full' && marker3?.rollback?.errors?.[0]?.attempts === 2, JSON.stringify(marker3));

    const oldId4 = -8806;
    const newId4 = -8807;
    await chatdata.saveChatInfo({ id: oldId4, title: 'Old4', type: 'group' }, { active: true });
    let err4 = null;
    try {
      await chatdata.migrateChatData(
        oldId4,
        newId4,
        { title: 'New4', type: 'supergroup' },
        {
          removeChatFn: async () => {
            throw new Error('removeChat boom 4');
          },
          rollbackFn: async () => {
            throw new Error('rollback crashed');
          },
        }
      );
    } catch (error) {
      err4 = error;
    }
    const marker4 = await store.getJSON(`chat:migration:${oldId4}`, null);
    check('migration: rollback exception recorded in marker', /removeChat boom 4/.test(String(err4)) && marker4?.rollbackIncomplete === true && /rollback crashed/.test(marker4?.rollback?.errors?.[0]?.error || ''), JSON.stringify(marker4));
  }

  // Повторный откат по маркеру rollbackIncomplete и снимку.
  {
    const oldId5 = -8808;
    const newId5 = -8809;
    await chatdata.saveChatInfo({ id: oldId5, title: 'Old5', type: 'group' }, { active: true });
    await chatdata.saveSettings(oldId5, { rules: { text: 'old5 rules' } });
    await store.setJSON(`trust:${oldId5}:555`, { count: 5, trusted: false });
    await chatdata.migrateChatData(
      oldId5,
      newId5,
      { title: 'New5', type: 'supergroup' },
      {
        removeChatFn: async () => { throw new Error('remove boom 5'); },
        rollbackFn: async () => ({ ok: false, errors: [{ operation: 'setJSON', target: `chat:info:${oldId5}`, attempts: 2, error: 'still down' }] }),
      }
    ).catch(() => {});
    const markerBefore = await store.getJSON(`chat:migration:${oldId5}`, null);
    const snapshotBefore = await store.getJSON(`chat:migration-snapshot:${oldId5}`, null);
    check('recovery: failed rollback keeps marker and snapshot', markerBefore?.rollbackIncomplete === true && Boolean(snapshotBefore) && snapshotBefore?.old?.info?.title === 'Old5', JSON.stringify({ markerBefore, hasSnapshot: Boolean(snapshotBefore) }));
    const rec = await chatdata.recoverIncompleteMigration(oldId5);
    const markerAfter = await store.getJSON(`chat:migration:${oldId5}`, null);
    check('recovery: retry restores old data and clears snapshot', rec.ok === true && rec.recovered === true && (await chatdata.getChatInfo(oldId5))?.title === 'Old5' && (await chatdata.getSettings(oldId5)).rules.text === 'old5 rules' && (await store.getJSON(`trust:${oldId5}:555`, null))?.count === 5 && (await chatdata.getChatInfo(newId5)) === null && (await store.getJSON(`trust:${newId5}:555`, null)) === null && (await store.kvGet(`chat:migration-snapshot:${oldId5}`)) === null, JSON.stringify({ rec, markerAfter }));
    check('recovery: marker marked recovered', markerAfter?.rollbackIncomplete === false && markerAfter?.rollback?.ok === true && Boolean(markerAfter?.recoveredAt), JSON.stringify(markerAfter));
    const recAgain = await chatdata.recoverIncompleteMigration(oldId5);
    check('recovery: repeat call is no-op', recAgain.ok === false && /не требуется/i.test(recAgain.error || ''), JSON.stringify(recAgain));
  }
  {
    const recMissing = await chatdata.recoverIncompleteMigration(-88999);
    check('recovery: missing marker reported', recMissing.ok === false && /не найден/i.test(recMissing.error || ''), JSON.stringify(recMissing));
  }
  {
    const oldId6 = -8810;
    const newId6 = -8811;
    await chatdata.saveChatInfo({ id: oldId6, title: 'Old6', type: 'group' }, { active: true });
    await chatdata.migrateChatData(
      oldId6,
      newId6,
      { title: 'New6', type: 'supergroup' },
      {
        removeChatFn: async () => { throw new Error('remove boom 6'); },
        rollbackFn: async () => ({ ok: false, errors: [{ operation: 'rollback', target: `${oldId6}->${newId6}`, error: 'initial fail' }] }),
      }
    ).catch(() => {});
    const recFail = await chatdata.recoverIncompleteMigration(oldId6, {
      rollbackFn: async () => ({ ok: false, errors: [{ operation: 'setJSON', target: `chat:info:${oldId6}`, attempts: 2, error: 'still broken' }] }),
    });
    const markerFail = await store.getJSON(`chat:migration:${oldId6}`, null);
    check('recovery: failure keeps snapshot and updates marker', recFail.ok === false && recFail.errors?.[0]?.error === 'still broken' && markerFail?.rollbackIncomplete === true && markerFail?.rollback?.errors?.[0]?.error === 'still broken' && Boolean(await store.kvGet(`chat:migration-snapshot:${oldId6}`)), JSON.stringify({ recFail, markerFail }));
    const recOk = await chatdata.recoverIncompleteMigration(oldId6);
    check('recovery: subsequent retry succeeds', recOk.ok === true && (await chatdata.getChatInfo(oldId6))?.title === 'Old6' && (await store.kvGet(`chat:migration-snapshot:${oldId6}`)) === null, JSON.stringify(recOk));
  }

  // Защита от миграции чата в самого себя.
  {
    const sameId = -8820;
    await chatdata.saveChatInfo({ id: sameId, title: 'Same', type: 'group' }, { active: true });
    let sameErr = null;
    try {
      await chatdata.migrateChatData(sameId, sameId, { title: 'Same2', type: 'supergroup' });
    } catch (error) {
      sameErr = error;
    }
    check('migration: same old/new id rejected', sameErr?.code === 'MIGRATION_SAME_CHAT' && (await chatdata.getChatInfo(sameId))?.title === 'Same', String(sameErr));
  }

  // removeChat сохраняет migration-ключи при keepMigrationKeys и удаляет по умолчанию.
  {
    const keepId = -8822;
    await store.setJSON(`chat:migration:${keepId}`, { from: keepId }, 60);
    await store.setJSON(`chat:migration-snapshot:${keepId}`, { oldId: keepId }, 60);
    await chatdata.removeChat(keepId, { releaseCaptchaUsers: false, keepMigrationKeys: true });
    check('removeChat: keepMigrationKeys preserves marker/snapshot', Boolean(await store.kvGet(`chat:migration:${keepId}`)) && Boolean(await store.kvGet(`chat:migration-snapshot:${keepId}`)));
    await chatdata.removeChat(keepId, { releaseCaptchaUsers: false });
    check('removeChat: default removes marker/snapshot', (await store.kvGet(`chat:migration:${keepId}`)) === null && (await store.kvGet(`chat:migration-snapshot:${keepId}`)) === null);
  }

  // Миграция с реальным removeChat сохраняет маркер во время removeChat и чистит после успеха.
  {
    const oldId7 = -8824;
    const newId7 = -8825;
    await chatdata.saveChatInfo({ id: oldId7, title: 'Old7', type: 'group' }, { active: true });
    const { removeChat } = await import(lib('chatdata/remove.js'));
    let markerDuringRemove = null;
    await chatdata.migrateChatData(oldId7, newId7, { title: 'New7', type: 'supergroup' }, {
      removeChatFn: async (id, opts) => {
        await removeChat(id, opts);
        markerDuringRemove = await store.kvGet(`chat:migration:${id}`);
      },
    });
    check('migration: marker kept during removeChat and cleaned after success', markerDuringRemove !== null && (await store.kvGet(`chat:migration:${oldId7}`)) === null && (await store.kvGet(`chat:migration-snapshot:${oldId7}`)) === null && (await chatdata.getChatInfo(newId7))?.title === 'New7', String(markerDuringRemove));
  }

  // recovery: отсутствующий снимок, пустой отчёт rollbackFn, исключение rollbackFn
  {
    const oldId8 = -8830;
    await store.setJSON(`chat:migration:${oldId8}`, { from: oldId8, to: -8831, rollbackIncomplete: true }, 60);
    const noSnap = await chatdata.recoverIncompleteMigration(oldId8);
    check('recovery: missing snapshot reported', noSnap.ok === false && /Снимок миграции не найден/.test(noSnap.error || ''), JSON.stringify(noSnap));

    await store.setJSON(`chat:migration-snapshot:${oldId8}`, { oldId: oldId8, newId: -8831, old: {}, newKeys: {} }, 60);
    const emptyReport = await chatdata.recoverIncompleteMigration(oldId8, { rollbackFn: async () => null });
    const marker1 = await store.getJSON(`chat:migration:${oldId8}`, null);
    check('recovery: empty rollback report recorded', emptyReport.ok === false && marker1?.rollbackIncomplete === true && /Пустой отчёт отката/.test(marker1?.rollback?.errors?.[0]?.error || ''), JSON.stringify({ emptyReport, marker1 }));

    const thrown = await chatdata.recoverIncompleteMigration(oldId8, { rollbackFn: async () => { throw new Error('recovery crash'); } });
    const marker2 = await store.getJSON(`chat:migration:${oldId8}`, null);
    check('recovery: rollback exception recorded', thrown.ok === false && /recovery crash/.test(marker2?.rollback?.errors?.[0]?.error || ''), JSON.stringify({ thrown, marker2 }));

    await store.setJSON(`chat:migration:${oldId8}`, { from: oldId8, to: -8831, rollbackIncomplete: false }, 60);
    const notNeeded = await chatdata.recoverIncompleteMigration(oldId8);
    check('recovery: completed migration returns not-needed', notNeeded.ok === false && /не требуется/.test(notNeeded.error || ''), JSON.stringify(notNeeded));
    await store.kvDel(`chat:migration:${oldId8}`, `chat:migration-snapshot:${oldId8}`);
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL MIGRATION TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
