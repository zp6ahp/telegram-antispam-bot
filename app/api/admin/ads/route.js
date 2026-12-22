import { NextResponse } from 'next/server';
import { requireGlobalAdmin, parseChatId, NO_STORE } from '@/lib/api-auth';
import { getChatInfo } from '@/lib/chatdata';
import { getAds, createAd, updateAd, deleteAd, normalizeAdInput } from '@/lib/ads';
import { readJsonBody } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GLOBAL_ONLY = 'Рекламой могут управлять только глобальные администраторы бота.';

const adsErrorStatus = (err) => (err?.code === 'ADS_BUSY' ? 409 : 500);

export async function GET(req) {
  const { error } = await requireGlobalAdmin(req, GLOBAL_ONLY);
  if (error) return error;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return NextResponse.json({ ok: false, error: 'Некорректный запрос.' }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(url.searchParams.get('chatId'));
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Не указан chatId.' }, { status: 400, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE });
  }
  const ads = await getAds(chatId);
  return NextResponse.json({ ok: true, ads, chat: { id: info.id, title: info.title } }, { headers: NO_STORE });
}

export async function POST(req) {
  const { error } = await requireGlobalAdmin(req, GLOBAL_ONLY);
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON.' }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(body.chatId);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Не указан chatId.' }, { status: 400, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE });
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) {
    return NextResponse.json({ ok: false, error: norm.errors.join(' ') }, { status: 400, headers: NO_STORE });
  }
  try {
    const ad = await createAd(chatId, norm.fields);
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Не удалось сохранить пост: ${err?.message || err}` },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}

export async function PUT(req) {
  const { error } = await requireGlobalAdmin(req, GLOBAL_ONLY);
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON.' }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(body.chatId);
  const id = String(body.id || '').trim();
  if (!chatId || !id) {
    return NextResponse.json({ ok: false, error: 'Не указан chatId или id поста.' }, { status: 400, headers: NO_STORE });
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) {
    return NextResponse.json({ ok: false, error: norm.errors.join(' ') }, { status: 400, headers: NO_STORE });
  }
  try {
    const ad = await updateAd(chatId, id, norm.fields);
    if (!ad) {
      return NextResponse.json({ ok: false, error: 'Пост не найден.' }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Не удалось сохранить пост: ${err?.message || err}` },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}

export async function DELETE(req) {
  const { error } = await requireGlobalAdmin(req, GLOBAL_ONLY);
  if (error) return error;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return NextResponse.json({ ok: false, error: 'Некорректный запрос.' }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(url.searchParams.get('chatId'));
  const id = String(url.searchParams.get('id') || '').trim();
  if (!chatId || !id) {
    return NextResponse.json({ ok: false, error: 'Не указан chatId или id поста.' }, { status: 400, headers: NO_STORE });
  }
  try {
    const removed = await deleteAd(chatId, id);
    if (!removed) {
      return NextResponse.json({ ok: false, error: 'Пост не найден.' }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, removed: id }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Не удалось удалить пост: ${err?.message || err}` },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}
