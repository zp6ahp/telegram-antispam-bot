import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { getChatIds, getChatInfo, getSettings } from '@/lib/chatdata';
import { processExpiredCaptchas } from '@/lib/captcha';
import { getApi } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runCron(req) {
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  }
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
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.description || error?.message || String(error) },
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
