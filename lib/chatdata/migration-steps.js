// @ts-check
import { setJSON, setAdd, kvKeys, kvRename } from '../store.js';
import { saveSettings } from '../settings-store.js';
import { sanitizeStats } from '../stats.js';
import { ADS_CHATS_KEY } from '../ads/keys.js';
import { updateAdDeletions } from './ad-deletions.js';
import { saveChatInfo } from './info.js';
import { CHAT_SCOPED_PREFIXES } from './chat-keys.js';

/**
 * Записывает данные нового чата по снимку старого и переносит per-user ключи.
 * Вынесено из migrate.js, чтобы оркестрация миграции оставалась компактной.
 * @param {{ oldId: any, newId: any, chat?: any, snapshot: any, movedKeys: any[] }} input
 * @returns {Promise<void>}
 */
export async function applyMigrationSteps({ oldId, newId, chat = {}, snapshot, movedKeys }) {
  const { old } = snapshot;
  await saveChatInfo(
    {
      id: Number(newId),
      title: chat.title || old.info?.title || 'Chat',
      type: 'supergroup',
      username: chat.username || old.info?.username || '',
    },
    { active: true }
  );
  await saveSettings(newId, old.settings);
  if (old.stats) await setJSON(`chat:stats:${newId}`, sanitizeStats(old.stats));
  if (Array.isArray(old.logs) && old.logs.length) {
    await setJSON(`chat:logs:${newId}`, old.logs.slice(0, 100));
  }
  if (old.captchas && typeof old.captchas === 'object') {
    await setJSON(`captchas:${newId}`, old.captchas);
  }
  if (Array.isArray(old.ads) && old.ads.length) {
    const movedAds = old.ads.map((/** @type {any} */ ad) => ({ ...ad, chatId: Number(newId) }));
    await setJSON(`ads:${newId}`, movedAds);
    await setAdd(ADS_CHATS_KEY, newId);
  }
  for (const prefix of CHAT_SCOPED_PREFIXES) {
    const prefixOld = `${prefix}:${oldId}:`;
    const prefixNew = `${prefix}:${newId}:`;
    const keys = await kvKeys(`${prefixOld}*`);
    for (const key of keys) {
      const suffix = key.slice(prefixOld.length);
      if (!suffix) continue;
      const target = `${prefixNew}${suffix}`;
      if (await kvRename(key, target)) movedKeys.push({ from: key, to: target });
    }
  }
  await updateAdDeletions((/** @type {any} */ entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    if (String(entry.chatId) !== oldId) return entry;
    return { ...entry, chatId: Number(newId) };
  });
}
