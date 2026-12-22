import { NextResponse } from 'next/server';
import { requireSharedSecret } from '@/lib/api-auth';
import { getChatIds, getChatInfo, getSettings } from '@/lib/chatdata';
import { processExpiredCaptchas } from '@/lib/captcha';
import { getApi } from '@/lib/telegram';
import { NO_STORE } from '@/lib/http';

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
    const errors = [];
    for (const id of ids) {
      try {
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
      } catch (chatError) {
        console.warn('[cron] chat processing failed:', id, chatError?.message || chatError);
        errors.push({ chatId: Number(id), error: String(chatError?.message || chatError).slice(0, 200) });
      }
    }
    return NextResponse.json(
      { ok: true, chats: ids.length, processed, details, ...(errors.length ? { errors } : {}) },
      { headers: NO_STORE }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.description || err?.message || String(err) },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function GET(req) {
  return runCron(req);
}

export async function POST(req) {
  return runCron(req);
}
