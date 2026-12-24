import { NextResponse } from 'next/server';
import { requireGlobalAdmin, parseChatId, NO_STORE } from '@/lib/api-auth';
import { getApi } from '@/lib/telegram';
import { sendAdNow } from '@/lib/ads';
import { readJsonBody } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ручная отправка рекламного поста прямо сейчас (только глобальные админы). */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, t(locale, 'api.adsGlobalOnly'));
  if (error) return error;
  const body = await readJsonBody(req);
  const chatId = parseChatId(body?.chatId);
  const id = String(body?.id || '').trim();
  if (!chatId || !id) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.chatOrPostIdRequired') },
      { status: 400, headers: NO_STORE }
    );
  }
  try {
    const api = await getApi();
    const result = await sendAdNow(api, chatId, id, { force: body?.force === true });
    if (!result.ok) {
      const message = result.code
        ? t(locale, result.code)
        : result.error || t(locale, 'api.sendPostFailed');
      return NextResponse.json(
        { ok: false, error: message, ad: result.ad },
        { status: result.busy || result.pending ? 409 : 400, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ok: true, ad: result.ad }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: String(err?.description || err?.message || err) },
      { status: 500, headers: NO_STORE }
    );
  }
}
