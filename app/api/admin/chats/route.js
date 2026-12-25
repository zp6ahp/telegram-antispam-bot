// @ts-check
import { NextResponse } from 'next/server';
import { requireSession, NO_STORE } from '@/lib/api-auth';
import { getAccessibleChats } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
export async function GET(req) {
  const { session, error } = await requireSession(req);
  if (error) return error;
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
    { headers: NO_STORE }
  );
}
