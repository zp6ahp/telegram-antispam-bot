import type { AsbChatId, AsbTelegramApi } from '@/types/domain.ts';
import { kvDel, kvKeys, setRemove } from '../store.ts';
import { ADS_CHATS_KEY } from '../ads/keys.ts';
import { updateAdDeletions, updateBotDeletions } from './ad-deletions.ts';
import { releasePendingCaptchaUsers } from '../captcha/cleanup.ts';
import { listChatScopedKeys, migrationMarkerKey, migrationSnapshotKey } from './chat-keys.ts';
import { invalidateSettingsCache } from '../settings-store.ts';
import { logger } from '../logger.ts';

export async function removeChat(
  chatId: AsbChatId,
  {
    releaseCaptchaUsers = true,
    api = null,
    keepMigrationKeys = false,
  }: { releaseCaptchaUsers?: boolean; api?: AsbTelegramApi | null; keepMigrationKeys?: boolean } = {}
): Promise<void> {
  const id = String(chatId);
  if (releaseCaptchaUsers) {
    try {
      await releasePendingCaptchaUsers(id, { api });
    } catch (error) {
      const e = error as { message?: string };
      logger.warn('[chatdata] release captcha users failed:', id, e?.message || error);
    }
  }
  const keys = [
    `chat:info:${id}`,
    `chat:settings:${id}`,
    `chat:stats:${id}`,
    `chat:logs:${id}`,
    `captchas:${id}`,
    `ads:${id}`,
    ...(keepMigrationKeys ? [] : [migrationMarkerKey(id), migrationSnapshotKey(id)]),
    ...(await listChatScopedKeys(id)),
    ...(await kvKeys(`ads:send-result:${id}:*`)),
  ];
  // Чистим ключи пачками, чтобы не упереться в лимит аргументов команды DEL.
  for (let i = 0; i < keys.length; i += 100) {
    await kvDel(...keys.slice(i, i + 100));
  }
  invalidateSettingsCache(id);
  await setRemove('chats', id);
  await setRemove(ADS_CHATS_KEY, id);
  await updateAdDeletions((entry) => (String(entry.chatId) === id ? null : entry));
  await updateBotDeletions((entry) => (String(entry.chatId) === id ? null : entry));
}
