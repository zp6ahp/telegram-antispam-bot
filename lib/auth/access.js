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
      /* пропускаем чат при ошибке проверки */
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

export async function canManageChat(session, chatId) {
  if (!session) return false;
  if (session.global) return true;
  const info = await getChatInfo(chatId);
  if (!info || !info.active) return false;
  try {
    return (await getChatAdminStatus(chatId, session.uid)) === 'admin';
  } catch {
    return false;
  }
}
