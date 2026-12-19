import { NextResponse } from 'next/server';
import { getSession, canManageChat } from '@/lib/auth';
import { getChatInfo, getSettings, saveSettings, getStats, getLogs } from '@/lib/chatdata';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseChatId(value) {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}

export async function GET(req, { params }) {
  const session = getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401 });
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400 });
  }
  if (!(await canManageChat(session, chatId))) {
    return NextResponse.json({ ok: false, error: 'Нет доступа к этому чату.' }, { status: 403 });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404 });
  }
  const [settings, stats, logs] = await Promise.all([
    getSettings(chatId),
    getStats(chatId),
    getLogs(chatId),
  ]);
  return NextResponse.json({
    ok: true,
    chat: {
      info,
      settings,
      stats,
      logs: logs.slice(0, 100),
    },
  });
}

export async function PUT(req, { params }) {
  const session = getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401 });
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400 });
  }
  if (!(await canManageChat(session, chatId))) {
    return NextResponse.json({ ok: false, error: 'Нет доступа к этому чату.' }, { status: 403 });
  }

  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON с настройками.' }, { status: 400 });
  }

  const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
  try {
    const settings = await saveSettings(chatId, patch);
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: `Не удалось сохранить настройки: ${error?.message || error}` },
      { status: 500 }
    );
  }
}
