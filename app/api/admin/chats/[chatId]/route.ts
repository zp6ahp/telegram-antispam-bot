import { NextResponse } from 'next/server';
import { requireSession, parseChatId, NO_STORE } from '@/lib/api-auth';
import { resolveChat } from '@/lib/api/chat-access';
import { getChatInfo, getSettings, saveSettings, getStats, getLogs, removeChat } from '@/lib/chatdata';
import { readJsonBody } from '@/lib/http';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * @param {Request} req
 * @param {{ params: Promise<{ chatId: string }> }} ctx
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ chatId: string }> }
) {
  const locale = resolveRequestLocale(req);
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (!resolved.ok) {
    return NextResponse.json(resolved.body, { status: resolved.status, headers: NO_STORE });
  }
  const { chatId } = resolved;

  const info = await getChatInfo(chatId);
  if (!info) {
    return apiError(locale, 'api.chatNotFound', undefined, 404);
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

/**
 * @param {Request} req
 * @param {{ params: Promise<{ chatId: string }> }} ctx
 */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ chatId: string }> }
) {
  const locale = resolveRequestLocale(req);
  const { chatId: raw } = await params;
  const resolved = await resolveChat(req, raw);
  if (!resolved.ok) {
    return NextResponse.json(resolved.body, { status: resolved.status, headers: NO_STORE });
  }
  const { chatId } = resolved;

  const info = await getChatInfo(chatId);
  if (!info) {
    return apiError(locale, 'api.chatNotFound', undefined, 404);
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return apiError(locale, 'api.expectedSettingsJson', undefined, 400);
  }

  const patch = body.settings && typeof body.settings === 'object' ? body.settings : body;
  try {
    const settings = await saveSettings(chatId, patch);
    return NextResponse.json({ ok: true, settings }, { headers: NO_STORE });
  } catch (err) {
    const e = (err as any);
    return apiError(locale, 'api.saveChatSettingsFailed', { error: e?.message || err }, 500);
  }
}

/** Удалить запись о чате из панели (например, старый ID после превращения группы в супергруппу). */
/**
 * @param {Request} req
 * @param {{ params: Promise<{ chatId: string }> }} ctx
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ chatId: string }> }
) {
  const locale = resolveRequestLocale(req);
  const { session, error } = await requireSession(req);
  if (error) return error;
  if (!session.global) {
    return apiError(locale, 'api.deleteChatForbidden', undefined, 403);
  }
  const { chatId: raw } = await params;
  const chatId = parseChatId(raw);
  if (!chatId) {
    return apiError(locale, 'api.invalidChatId', undefined, 400);
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return apiError(locale, 'api.chatNotFound', undefined, 404);
  }
  try {
    await removeChat(chatId);
    return NextResponse.json({ ok: true, removed: Number(chatId) }, { headers: NO_STORE });
  } catch (err) {
    const e = (err as any);
    return apiError(locale, 'api.deleteChatFailed', { error: e?.message || err }, 500);
  }
}
