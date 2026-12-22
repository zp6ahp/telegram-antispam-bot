import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { getChatIds, getChatInfo, getSettings } from '@/lib/chatdata';
import { processExpiredCaptchas } from '@/lib/captcha';
import { getApi } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCron(req) {
  const { error } = await requireSharedSecret(req);
  if (error) return error;
  try {
    const api = await getApi();
    const ids = await getChatIds();
    let processed = 0;
    const details = [];
    for (const id of ids) {
      const info = await getChatInfo(id);
      if (!info || !info.active) continue;
      const settings = await getSettings(id);
      if (!settings.enabled) continue;
      const count = await processExpiredCaptchas({
        api,
        chatId: id,
        chatTitle: info.title || '',
        settings,
      });
      if (count) {
        processed += count;
        details.push({ chatId: Number(id), processed: count });
      }
    }
    return NextResponse.json({ ok: true, chats: ids.length, processed, details });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.description || err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function GET(req) {
  return runCron(req);
}

export async function POST(req) {
  return runCron(req);
}
