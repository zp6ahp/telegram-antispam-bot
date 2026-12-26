import { setJSON, setAdd, kvKeys, kvRename } from '../store.ts';
import { saveSettings } from '../settings-store.ts';
import { sanitizeStats } from '../stats.ts';
import { ADS_CHATS_KEY } from '../ads/keys.ts';
import { updateAdDeletions, updateBotDeletions } from './ad-deletions.ts';
import { saveChatInfo } from './info.ts';
import { CHAT_SCOPED_PREFIXES } from './chat-keys.ts';
import type { AsbAd, AsbChatId } from '@/types/domain.ts';
import type { MigrationSnapshot } from './migration-snapshot.ts';

/**
 * Записывает данные нового чата по снимку старого и переносит per-user ключи.
 * Вынесено из migrate.ts, чтобы оркестрация миграции оставалась компактной.
 */
export async function applyMigrationSteps({
  oldId,
  newId,
  chat = {},
  snapshot,
  movedKeys,
}: {
  oldId: AsbChatId;
  newId: AsbChatId;
  chat?: { title?: string; username?: string; [key: string]: unknown };
  snapshot: MigrationSnapshot;
  movedKeys: { from: string; to: string }[];
}): Promise<void> {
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
    const movedAds = old.ads.map((ad: AsbAd) => ({ ...ad, chatId: Number(newId) }));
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
  await updateAdDeletions((entry) =>
    String(entry.chatId) === oldId ? { ...entry, chatId: Number(newId) } : entry
  );
  await updateBotDeletions((entry) =>
    String(entry.chatId) === oldId ? { ...entry, chatId: Number(newId) } : entry
  );
}
