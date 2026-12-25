// @ts-check
import { setJSON, setAdd, setRemove, kvDel, kvRename } from '../store.js';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.js';

const defaultOps = { setJSON, setAdd, setRemove, kvDel, kvRename };

/**
 * Откатывает частично выполненную миграцию чата к снимку.
 * Каждая операция повторяется `retries` раз; ошибки не прерывают остальные
 * шаги, а собираются в отчёт { ok, errors } для маркера миграции.
 * @param {any} snapshot
 * @param {{ ops?: any, retries?: number, retryDelayMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, errors: any[] }>}
 */
export async function rollbackMigration(snapshot, { ops = defaultOps, retries = 1, retryDelayMs = 0 } = {}) {
  /** @type {any[]} */
  const errors = [];
  /** @param {string} operation @param {string} target @param {() => Promise<any>} fn @returns {Promise<boolean>} */
  const run = async (operation, target, fn) => {
    /** @type {any} */
    let lastError;
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        await fn();
        return true;
      } catch (error) {
        lastError = error;
        if (attempt <= retries && retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
        }
      }
    }
    errors.push({
      operation,
      target,
      attempts: retries + 1,
      error: String(lastError?.message || lastError).slice(0, 300),
    });
    return false;
  };

  const { oldId, newId, newKeys = {}, newBefore = {}, old = {}, movedKeys = [] } = snapshot || {};

  // 1. Возвращаем per-user ключи, перенесённые из старого чата в новый.
  for (const { from, to } of [...movedKeys].reverse()) {
    await run('kvRename', `${to}->${from}`, () => ops.kvRename(to, from));
  }

  // 2. Восстанавливаем ключи нового чата к состоянию до миграции.
  for (const [name, key] of Object.entries(newKeys)) {
    const before = newBefore?.[name];
    if (before === null || before === undefined) {
      await run('kvDel', key, () => ops.kvDel(key));
    } else {
      await run('setJSON', key, () => ops.setJSON(key, before));
    }
  }

  // 3. Восстанавливаем membership-сеты.
  /** @param {string} setKey @param {any} before @param {any[]} ids @returns {Promise<void>} */
  const restoreSet = async (setKey, before, ids) => {
    if (!Array.isArray(before)) return;
    for (const id of ids) {
      const target = String(id);
      if (before.includes(target)) {
        await run('setAdd', `${setKey}:${target}`, () => ops.setAdd(setKey, target));
      } else {
        await run('setRemove', `${setKey}:${target}`, () => ops.setRemove(setKey, target));
      }
    }
  };
  await restoreSet('chats', snapshot?.chatsBefore, [oldId, newId]);
  await restoreSet(ADS_CHATS_KEY, snapshot?.adsChatsBefore, [oldId, newId]);

  // 4. Возвращаем данные старого чата (или удаляем, если до миграции их не было).
  const oldKeys = {
    info: `chat:info:${oldId}`,
    settings: `chat:settings:${oldId}`,
    stats: `chat:stats:${oldId}`,
    logs: `chat:logs:${oldId}`,
    captchas: `captchas:${oldId}`,
    ads: `ads:${oldId}`,
  };
  for (const [name, key] of Object.entries(oldKeys)) {
    const value = old?.[name];
    if (value === null || value === undefined) {
      await run('kvDel', key, () => ops.kvDel(key));
    } else {
      await run('setJSON', key, () => ops.setJSON(key, value));
    }
  }

  const adDeletions = old?.adDeletions;
  if (adDeletions === null || adDeletions === undefined) {
    await run('kvDel', AD_DELETIONS_KEY, () => ops.kvDel(AD_DELETIONS_KEY));
  } else {
    await run('setJSON', AD_DELETIONS_KEY, () => ops.setJSON(AD_DELETIONS_KEY, adDeletions));
  }

  return { ok: errors.length === 0, errors };
}
