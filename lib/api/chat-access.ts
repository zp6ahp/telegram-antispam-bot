import type { AsbSession } from '@/types/domain.ts';
import { getSession, getChatAccess } from '../auth.ts';
import { getChatInfo } from '../chatdata.ts';
import { resolveRequestLocale } from '../i18n/index.ts';
import { apiErrorPayload } from '../api-response.ts';
import type { ApiErrorBody } from '../error-codes.ts';

export type ResolveChatResult =
  | { ok: true; session: AsbSession; chatId: string }
  | { ok: false; status: number; body: ApiErrorBody };

/** Проверяет сессию, ID чата и доступ; возвращает plain-объект для роутов. */
export async function resolveChat(req: Request, rawChatId: unknown): Promise<ResolveChatResult> {
  const locale = resolveRequestLocale(req);
  const session = await getSession(req);
  if (!session) {
    return { ok: false, status: 401, body: apiErrorPayload(locale, 'api.unauthorized') };
  }
  const chatId = String(rawChatId ?? '');
  if (!/^-?\d+$/.test(chatId)) {
    return { ok: false, status: 400, body: apiErrorPayload(locale, 'api.invalidChatId') };
  }
  if (session.global) {
    const info = await getChatInfo(chatId);
    if (!info) {
      return { ok: false, status: 404, body: apiErrorPayload(locale, 'api.chatNotFound') };
    }
    return { ok: true, session, chatId };
  }
  const access = await getChatAccess(session, chatId);
  if (!access.ok) {
    if (access.reason === 'not_found') {
      return { ok: false, status: 404, body: apiErrorPayload(locale, 'api.chatNotFound') };
    }
    if (access.reason === 'unknown') {
      return {
        ok: false,
        status: 503,
        body: { ...apiErrorPayload(locale, 'api.accessUnknown'), code: 'ACCESS_UNKNOWN' },
      };
    }
    return { ok: false, status: 403, body: apiErrorPayload(locale, 'api.chatAccessDenied') };
  }
  return { ok: true, session, chatId };
}
