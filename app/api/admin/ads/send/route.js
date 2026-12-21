import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getApi } from '@/lib/telegram';
import { sendAdNow } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Ручная отправка рекламного поста прямо сейчас (только глобальные админы). */
export async function POST(req) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  if (!session.global) {
    return NextResponse.json(
      { ok: false, error: 'Рекламой могут управлять только глобальные администраторы бота.' },
      { status: 403, headers: NO_STORE }
    );
  }
  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const chatId = /^-?\d+$/.test(String(body?.chatId ?? '')) ? String(body.chatId) : null;
  const id = String(body?.id || '').trim();
  if (!chatId || !id) {
    return NextResponse.json({ ok: false, error: 'Не указан chatId или id поста.' }, { status: 400, headers: NO_STORE });
  }
  try {
    const api = await getApi();
    const result = await sendAdNow(api, chatId, id);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error || 'Не удалось отправить пост.', ad: result.ad },
        { status: 400, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ok: true, ad: result.ad }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: String(error?.description || error?.message || error) },
      { status: 500, headers: NO_STORE }
    );
  }
}
