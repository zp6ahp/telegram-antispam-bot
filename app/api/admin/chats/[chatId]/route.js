import { NextResponse } from 'next/server';
import { getSession, canManageChat } from '@/lib/auth';
import { getChatInfo, getSettings, saveSettings, getStats, getLogs, removeChat } from '@/lib/chatdata';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

function parseChatId(value) {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}

export async function GET(req, { params }) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400, headers: NO_STORE });
  }
  if (!(await canManageChat(session, chatId))) {
    return NextResponse.json({ ok: false, error: 'Нет доступа к этому чату.' }, { status: 403, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE });
  }
  const [settings, stats, logs] = await Promise.all([
    getSettings(chatId),
    getStats(chatId),
    getLogs(chatId),
  ]);
  return NextResponse.json(
    {
      ok: true,
      chat: {
        info,
        settings,
        stats,
        logs: logs.slice(0, 100),
      },
    },
    { headers: NO_STORE }
  );
}

export async function PUT(req, { params }) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400, headers: NO_STORE });
  }
  if (!(await canManageChat(session, chatId))) {
    return NextResponse.json({ ok: false, error: 'Нет доступа к этому чату.' }, { status: 403, headers: NO_STORE });
  }

  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON с настройками.' }, { status: 400, headers: NO_STORE });
  }

  const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
  try {
    const settings = await saveSettings(chatId, patch);
    return NextResponse.json({ ok: true, settings }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: `Не удалось сохранить настройки: ${error?.message || error}` },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** Удалить запись о чате из панели (например, старый ID после превращения группы в супергруппу). */
export async function DELETE(req, { params }) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  if (!session.global) {
    return NextResponse.json(
      { ok: false, error: 'Удалять чаты из списка могут только администраторы бота.' },
      { status: 403, headers: NO_STORE }
    );
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE });
  }
  try {
    await removeChat(chatId);
    return NextResponse.json({ ok: true, removed: Number(chatId) }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: `Не удалось удалить чат: ${error?.message || error}` },
      { status: 500, headers: NO_STORE }
    );
  }
}
