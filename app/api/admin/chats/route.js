import { NextResponse } from 'next/server';
import { getSession, getAccessibleChats } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: 'Не авторизован.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const chats = await getAccessibleChats(session);
  return NextResponse.json(
    {
      ok: true,
      chats: chats.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        username: c.username || '',
        active: c.active !== false,
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
