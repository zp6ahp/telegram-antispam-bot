import { NextResponse } from 'next/server';
import { getSession, getAccessibleChats, publicUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const session = getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401 });
  }
  const chats = await getAccessibleChats(session);
  return NextResponse.json({
    ok: true,
    user: publicUser(session),
    chats: chats.map((c) => ({
      id: c.id,
      title: c.title,
      type: c.type,
      username: c.username || '',
      active: c.active !== false,
    })),
  });
}
