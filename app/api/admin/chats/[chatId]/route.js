import { NextResponse } from 'next/server';
import { requireSession, parseChatId, NO_STORE } from '@/lib/api-auth';
import { getChatAccess } from '@/lib/auth';
import { getChatInfo, getSettings, saveSettings, getStats, getLogs, removeChat } from '@/lib/chatdata';
import { readJsonBody } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveChat(req, rawChatId) {
  const { session, error } = await requireSession(req);
  if (error) return { error };
  const chatId = parseChatId(rawChatId);
  if (!chatId) {
    return {
      error: NextResponse.json({ ok: false, error: 'Некорректный ID чата.' }, { status: 400, headers: NO_STORE }),
    };
  }
  const access = await getChatAccess(session, chatId);
  if (!access.ok) {
    if (access.reason === 'not_found') {
      return {
        error: NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE }),
      };
    }
    if (access.reason === 'unknown') {
      return {
        error: NextResponse.json(
          {
            ok: false,
            code: 'ACCESS_UNKNOWN',
            error:
              'Не удалось проверить права администратора в этом чате (Telegram API временно недоступен). Попробуйте позже.',
          },
          { status: 503, headers: NO_STORE }
        ),
      };
    }
    return {
      error: NextResponse.json({ ok: false, error: 'Нет доступа к этому чату.' }, { status: 403, headers: NO_STORE }),
    };
  }
  return { session, chatId };
}

export async function GET(req, { params }) {
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (resolved.error) return resolved.error;
  const { chatId } = resolved;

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
    { ok: true, chat: { info, settings, stats, logs: logs.slice(0, 100) } },
    { headers: NO_STORE }
  );
}

export async function PUT(req, { params }) {
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (resolved.error) return resolved.error;
  const { chatId } = resolved;

  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: 'Чат не найден.' }, { status: 404, headers: NO_STORE });
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON с настройками.' }, { status: 400, headers: NO_STORE });
  }

  const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
  try {
    const settings = await saveSettings(chatId, patch);
    return NextResponse.json({ ok: true, settings }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Не удалось сохранить настройки: ${err?.message || err}` },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** Удалить запись о чате из панели (например, старый ID после превращения группы в супергруппу). */
export async function DELETE(req, { params }) {
  const { session, error } = await requireSession(req);
  if (error) return error;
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
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `Не удалось удалить чат: ${err?.message || err}` },
      { status: 500, headers: NO_STORE }
    );
  }
}
