// @ts-check
import { NextResponse } from 'next/server';
import { clearSessionCookie, getSession, revokeSession } from '@/lib/auth';
import { NO_STORE } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
export async function POST(req) {
  try {
    const session = await getSession(req);
    if (session) await revokeSession(session);
  } catch {
    /* всё равно очищаем cookie */
  }
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.headers.append('Set-Cookie', clearSessionCookie());
  return res;
}
