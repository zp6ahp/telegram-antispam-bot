import { NextResponse } from 'next/server';
import { requireGlobalAdmin, parseChatId, NO_STORE } from '@/lib/api-auth';
import { getApi } from '@/lib/telegram';
import { sendAdNow } from '@/lib/ads';
import { readJsonBody } from '@/lib/http';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { errorMessage } from '@/lib/errors';
import { logger } from '@/lib/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ручная отправка рекламного поста прямо сейчас (только глобальные админы). */
export async function POST(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.adsGlobalOnly');
  if (error) return error;
  const body = await readJsonBody(req);
  const chatId = parseChatId(body?.chatId);
  const id = String(body?.id || '').trim();
  if (!chatId || !id) {
    return apiError(locale, 'api.chatOrPostIdRequired', undefined, 400);
  }
  try {
    const api = await getApi();
    const result = await sendAdNow(api, chatId, id, { force: body?.force === true });
    if (!result.ok) {
      const status = result.busy || result.pending ? 409 : 400;
      if (result.code) {
        return apiError(locale, result.code, undefined, status, { ad: result.ad });
      }
      return NextResponse.json(
        { ok: false, error: result.error, ad: result.ad },
        { status, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ok: true, ad: result.ad }, { headers: NO_STORE });
  } catch (err) {
    logger.error('[ads/send] error:', errorMessage(err));
    return apiError(locale, 'api.sendPostFailed', undefined, 500);
  }
}
