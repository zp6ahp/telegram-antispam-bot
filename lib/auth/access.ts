import type { AsbChatId, AsbChatInfo } from '@/types/domain.ts';
import { getChatIds, getChatInfo, getChatInfos } from '../chatdata.ts';
import { getChatAdminStatus } from '../telegram.ts';
import { mapLimit } from '../async.ts';

type AccessSession = { uid: number; global?: boolean };

export async function getAccessibleChats(
  session: AccessSession | null | undefined
): Promise<AsbChatInfo[]> {
  if (!session) return [];
  const ids = await getChatIds();
  const infos = (await getChatInfos(ids)).filter((info): info is AsbChatInfo => Boolean(info));
  const checked = await mapLimit(infos, 5, async (info) => {
    if (session.global) return info;
    if (!info.active) return null;
    try {
      const status = await getChatAdminStatus(String(info.id), session.uid);
      if (status === 'admin') return info;
      if (status === 'unknown') return { ...info, accessUnknown: true };
      return null;
    } catch {
      // Не удалось проверить права — показываем чат с предупреждением, а не скрываем молча.
      return { ...info, accessUnknown: true };
    }
  });
  const out = checked.filter((item): item is AsbChatInfo => Boolean(item));
  out.sort((a, b) => {
    const aa = a.active !== false ? 0 : 1;
    const bb = b.active !== false ? 0 : 1;
    if (aa !== bb) return aa - bb;
    return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
  });
  return out;
}

export async function getChatAccess(
  session: AccessSession | null | undefined,
  chatId: AsbChatId
): Promise<{ ok: boolean; reason?: string }> {
  if (!session) return { ok: false, reason: 'unauthenticated' };
  if (session.global) return { ok: true };
  const info = await getChatInfo(chatId);
  if (!info) return { ok: false, reason: 'not_found' };
  if (!info.active) return { ok: false, reason: 'inactive' };
  try {
    const status = await getChatAdminStatus(chatId, session.uid);
    if (status === 'admin') return { ok: true };
    if (status === 'unknown') return { ok: false, reason: 'unknown' };
    return { ok: false, reason: 'forbidden' };
  } catch {
    return { ok: false, reason: 'unknown' };
  }
}

export async function canManageChat(
  session: AccessSession | null | undefined,
  chatId: AsbChatId
): Promise<boolean> {
  return (await getChatAccess(session, chatId)).ok;
}
