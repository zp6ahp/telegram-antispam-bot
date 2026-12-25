import type { AsbChatId, AsbChatInfo } from '@/types/domain.ts';
import { getJSON, getJSONMany, setJSON, setAdd, setMembers, withLock } from '../store.ts';

export async function getChatIds(): Promise<string[]> {
  return setMembers('chats');
}

export async function getChatInfo(chatId: AsbChatId): Promise<AsbChatInfo | null> {
  return getJSON<AsbChatInfo>(`chat:info:${chatId}`, null);
}

/** Батч-чтение информации о чатах (один redisPipeline на все ключи). */
export async function getChatInfos(chatIds: AsbChatId[]): Promise<(AsbChatInfo | null)[]> {
  const rows = await getJSONMany(chatIds.map((id) => `chat:info:${id}`));
  return rows.map((item) => (item && typeof item === 'object' ? (item as AsbChatInfo) : null));
}

export interface SaveChatInfoInput {
  id: number | string;
  title?: string;
  username?: string;
  type?: string;
}

/**
 * Сохраняет/обновляет информацию о чате и добавляет его в общий список.
 */
export async function saveChatInfo(
  chat: SaveChatInfoInput,
  opts: { active?: boolean } = {}
): Promise<AsbChatInfo> {
  const id = String(chat.id);
  return withLock(`lock:chat:info:${id}`, async () => {
    const existing = (await getChatInfo(id)) || null;
    const info: AsbChatInfo = {
      id: Number(chat.id),
      title: chat.title || existing?.title || 'Untitled',
      username: chat.username ?? existing?.username ?? '',
      type: chat.type || existing?.type || 'supergroup',
      active: opts.active !== undefined ? Boolean(opts.active) : (existing?.active ?? true),
      addedAt: existing?.addedAt || Date.now(),
      updatedAt: Date.now(),
    };
    await setJSON(`chat:info:${id}`, info);
    await setAdd('chats', id);
    return info;
  });
}

export async function markChatInactive(chatId: AsbChatId): Promise<AsbChatInfo | null> {
  return withLock(`lock:chat:info:${String(chatId)}`, async () => {
    const info = await getChatInfo(chatId);
    if (!info) return null;
    info.active = false;
    info.updatedAt = Date.now();
    await setJSON(`chat:info:${chatId}`, info);
    return info;
  });
}
