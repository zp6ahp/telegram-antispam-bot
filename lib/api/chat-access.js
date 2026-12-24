import { getSession, getChatAccess } from '../auth.js';
import { getChatInfo } from '../chatdata.js';
import { resolveRequestLocale, t } from '../i18n/index.js';

/** Проверяет сессию, ID чата и доступ; возвращает plain-объект для роутов. */
export async function resolveChat(req, rawChatId) {
  const locale = resolveRequestLocale(req);
  const session = await getSession(req);
  if (!session) {
    return { ok: false, status: 401, body: { ok: false, error: t(locale, 'api.unauthorized') } };
  }
  const chatId = String(rawChatId ?? '');
  if (!/^-?\d+$/.test(chatId)) {
    return { ok: false, status: 400, body: { ok: false, error: t(locale, 'api.invalidChatId') } };
  }
  if (session.global) {
    const info = await getChatInfo(chatId);
    if (!info) {
      return { ok: false, status: 404, body: { ok: false, error: t(locale, 'api.chatNotFound') } };
    }
    return { ok: true, session, chatId };
  }
  const access = await getChatAccess(session, chatId);
  if (!access.ok) {
    if (access.reason === 'not_found') {
      return { ok: false, status: 404, body: { ok: false, error: t(locale, 'api.chatNotFound') } };
    }
    if (access.reason === 'unknown') {
      return {
        ok: false,
        status: 503,
        body: {
          ok: false,
          code: 'ACCESS_UNKNOWN',
          error: t(locale, 'api.accessUnknown'),
        },
      };
    }
    return { ok: false, status: 403, body: { ok: false, error: t(locale, 'api.chatAccessDenied') } };
  }
  return { ok: true, session, chatId };
}
