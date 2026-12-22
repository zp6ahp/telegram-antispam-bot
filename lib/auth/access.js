import { getChatIds, getChatInfo } from '../chatdata.js';
import { getChatAdminStatus } from '../telegram.js';

// ---------- access helpers ----------

export async function getAccessibleChats(session) {
  if (!session) return [];
  const ids = await getChatIds();
  const infos = (await Promise.all(ids.map((id) => getChatInfo(id)))).filter(Boolean);
  const out = [];
  for (const info of infos) {
    if (session.global) {
      out.push(info);
      continue;
    }
    if (!info.active) continue;
    try {
      const status = await getChatAdminStatus(String(info.id), session.uid);
      if (status === 'admin') out.push(info);
      else if (status === 'unknown') out.push({ ...info, accessUnknown: true });
    } catch {
      // Не удалось проверить права — показываем чат с предупреждением, а не скрываем молча.
      out.push({ ...info, accessUnknown: true });
    }
  }
  out.sort((a, b) => {
    const aa = a.active !== false ? 0 : 1;
    const bb = b.active !== false ? 0 : 1;
    if (aa !== bb) return aa - bb;
    return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
  });
  return out;
}

/**
 * Проверяет доступ к управлению чатом и возвращает причину отказа.
 * reason: 'unauthenticated' | 'not_found' | 'inactive' | 'unknown' | 'forbidden'
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
export async function getChatAccess(session, chatId) {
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

export async function canManageChat(session, chatId) {
  return (await getChatAccess(session, chatId)).ok;
}
