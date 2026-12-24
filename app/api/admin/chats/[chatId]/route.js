import { NextResponse } from 'next/server';
import { requireSession, parseChatId, NO_STORE } from '@/lib/api-auth';
import { resolveChat } from '@/lib/api/chat-access';
import { getChatInfo, getSettings, saveSettings, getStats, getLogs, removeChat } from '@/lib/chatdata';
import { readJsonBody } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req, { params }) {
  const locale = resolveRequestLocale(req);
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (!resolved.ok) {
    return NextResponse.json(resolved.body, { status: resolved.status, headers: NO_STORE });
  }
  const { chatId } = resolved;

  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatNotFound') }, { status: 404, headers: NO_STORE });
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
  const locale = resolveRequestLocale(req);
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (!resolved.ok) {
    return NextResponse.json(resolved.body, { status: resolved.status, headers: NO_STORE });
  }
  const { chatId } = resolved;

  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatNotFound') }, { status: 404, headers: NO_STORE });
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.expectedSettingsJson') },
      { status: 400, headers: NO_STORE }
    );
  }

  const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
  try {
    const settings = await saveSettings(chatId, patch);
    return NextResponse.json({ ok: true, settings }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.saveChatSettingsFailed', { error: err?.message || err }) },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** Удалить запись о чате из панели (например, старый ID после превращения группы в супергруппу). */
export async function DELETE(req, { params }) {
  const locale = resolveRequestLocale(req);
  const { session, error } = await requireSession(req);
  if (error) return error;
  if (!session.global) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.deleteChatForbidden') },
      { status: 403, headers: NO_STORE }
    );
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.invalidChatId') },
      { status: 400, headers: NO_STORE }
    );
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatNotFound') }, { status: 404, headers: NO_STORE });
  }
  try {
    await removeChat(chatId);
    return NextResponse.json({ ok: true, removed: Number(chatId) }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.deleteChatFailed', { error: err?.message || err }) },
      { status: 500, headers: NO_STORE }
    );
  }
}
