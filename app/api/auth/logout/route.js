import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth';
import { NO_STORE } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.headers.append('Set-Cookie', clearSessionCookie());
  return res;
}
