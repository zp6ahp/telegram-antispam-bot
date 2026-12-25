import type { AsbChatId } from '@/types/domain.ts';
import { kvKeys } from '../store.ts';

// Префиксы ключей с форматом `<prefix>:<chatId>:<userId>` — их нужно чистить
// при удалении чата и переносить при смене ID (группа → супергруппа).
export const CHAT_SCOPED_PREFIXES = ['warns', 'trust', 'flood', 'dup', 'member', 'reportcd', 'join'];

export const migrationMarkerKey = (oldId: AsbChatId): string => `chat:migration:${oldId}`;
export const migrationSnapshotKey = (oldId: AsbChatId): string => `chat:migration-snapshot:${oldId}`;

export async function listChatScopedKeys(chatId: AsbChatId): Promise<string[]> {
  const id = String(chatId);
  const keys: string[] = [];
  for (const prefix of CHAT_SCOPED_PREFIXES) {
    const found = await kvKeys(`${prefix}:${id}:*`);
    keys.push(...found);
  }
  return keys;
}
