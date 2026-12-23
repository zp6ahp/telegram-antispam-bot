import { getSession, getChatAccess } from '../auth.js';
import { getChatInfo } from '../chatdata.js';

/** Проверяет сессию, ID чата и доступ; возвращает plain-объект для роутов. */
export async function resolveChat(req, rawChatId) {
  const session = await getSession(req);
  if (!session) {
    return { ok: false, status: 401, body: { ok: false, error: 'Не авторизован.' } };
  }
  const chatId = String(rawChatId ?? '');
  if (!/^-?\d+$/.test(chatId)) {
    return { ok: false, status: 400, body: { ok: false, error: 'Некорректный ID чата.' } };
  }
  if (session.global) {
    const info = await getChatInfo(chatId);
    if (!info) return { ok: false, status: 404, body: { ok: false, error: 'Чат не найден.' } };
    return { ok: true, session, chatId };
  }
  const access = await getChatAccess(session, chatId);
  if (!access.ok) {
    if (access.reason === 'not_found') {
      return { ok: false, status: 404, body: { ok: false, error: 'Чат не найден.' } };
    }
    if (access.reason === 'unknown') {
      return {
        ok: false,
        status: 503,
        body: {
          ok: false,
          code: 'ACCESS_UNKNOWN',
          error:
            'Не удалось проверить права администратора в этом чате (Telegram API временно недоступен). Попробуйте позже.',
        },
      };
    }
    return { ok: false, status: 403, body: { ok: false, error: 'Нет доступа к этому чату.' } };
  }
  return { ok: true, session, chatId };
}
