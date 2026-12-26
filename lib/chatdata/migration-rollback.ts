import { setJSON, setAdd, setRemove, kvDel, kvRename } from '../store.ts';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.ts';
import { BOT_DELETIONS_KEY } from '../deletion-queue.ts';
import type { MigrationReport, MigrationRollbackError } from './migration-marker.ts';
import type { MigrationSnapshot } from './migration-snapshot.ts';
import { errorMessage } from '../errors.ts';

export interface RollbackOps {
  setJSON(key: string, value: unknown, ttlSec?: number): Promise<unknown>;
  setAdd(key: string, member: string | number): Promise<unknown>;
  setRemove(key: string, member: string | number): Promise<unknown>;
  kvDel(...keys: string[]): Promise<unknown>;
  kvRename(oldKey: string, newKey: string): Promise<unknown>;
}

const defaultOps: RollbackOps = { setJSON, setAdd, setRemove, kvDel, kvRename };


/**
 * Откатывает частично выполненную миграцию чата к снимку.
 * Каждая операция повторяется `retries` раз; ошибки не прерывают остальные
 * шаги, а собираются в отчёт { ok, errors } для маркера миграции.
 */
export async function rollbackMigration(
  snapshot: MigrationSnapshot | null | undefined,
  {
    ops = defaultOps,
    retries = 1,
    retryDelayMs = 0,
  }: { ops?: RollbackOps; retries?: number; retryDelayMs?: number } = {}
): Promise<MigrationReport> {
  const errors: MigrationRollbackError[] = [];
  const run = async (operation: string, target: string, fn: () => Promise<unknown>): Promise<boolean> => {
    let lastError: unknown;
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
      error: errorMessage(lastError).slice(0, 300),
    });
    return false;
  };

  const snap = (snapshot || {}) as Partial<MigrationSnapshot>;
  const {
    oldId,
    newId,
    newKeys = {},
    newBefore = {},
    old = {},
    movedKeys = [],
  } = snap;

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
  const restoreSet = async (setKey: string, before: unknown, ids: unknown[]): Promise<void> => {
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
  await restoreSet('chats', snap.chatsBefore, [oldId, newId]);
  await restoreSet(ADS_CHATS_KEY, snap.adsChatsBefore, [oldId, newId]);

  // 4. Возвращаем данные старого чата (или удаляем, если до миграции их не было).
  const oldKeys = {
    info: `chat:info:${oldId}`,
    settings: `chat:settings:${oldId}`,
    stats: `chat:stats:${oldId}`,
    logs: `chat:logs:${oldId}`,
    captchas: `captchas:${oldId}`,
    ads: `ads:${oldId}`,
  };
  const oldRecord = old as Record<string, unknown>;
  for (const [name, key] of Object.entries(oldKeys)) {
    const value = oldRecord[name];
    if (value === null || value === undefined) {
      await run('kvDel', key, () => ops.kvDel(key));
    } else {
      await run('setJSON', key, () => ops.setJSON(key, value));
    }
  }

  const adDeletions = oldRecord.adDeletions;
  if (adDeletions === null || adDeletions === undefined) {
    await run('kvDel', AD_DELETIONS_KEY, () => ops.kvDel(AD_DELETIONS_KEY));
  } else {
    await run('setJSON', AD_DELETIONS_KEY, () => ops.setJSON(AD_DELETIONS_KEY, adDeletions));
  }

  if (oldRecord.botDeletions !== undefined) {
    const botDeletions = oldRecord.botDeletions;
    if (botDeletions === null) {
      await run('kvDel', BOT_DELETIONS_KEY, () => ops.kvDel(BOT_DELETIONS_KEY));
    } else {
      await run('setJSON', BOT_DELETIONS_KEY, () => ops.setJSON(BOT_DELETIONS_KEY, botDeletions));
    }
  }

  return { ok: errors.length === 0, errors };
}
