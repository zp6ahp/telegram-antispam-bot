import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { applyWebhook, removeWebhook } from '@/lib/webhook-setup';
import { getConfig, storageConfigured } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runSetup(req, dropPendingUpdates) {
  if (!checkSharedSecret(getRequestSecret(req))) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Неверный секрет. Передайте ?secret=SETUP_SECRET или заголовок Authorization: Bearer <SETUP_SECRET>.',
      },
      { status: 403 }
    );
  }
  const config = getConfig();
  try {
    const result = await applyWebhook({ dropPendingUpdates });
    return NextResponse.json({
      ok: true,
      ...result,
      storage: storageConfigured() ? 'redis' : 'memory',
      warnings: [
        ...(storageConfigured()
          ? []
          : ['Redis не настроен: данные не будут сохраняться на Vercel. Подключите Upstash Redis / Vercel KV.']),
        ...(config.webhookSecret
          ? []
          : ['TELEGRAM_WEBHOOK_SECRET не задан — вебхук принимает запросы без проверки секрета.']),
        ...(config.adminIds.length
          ? []
          : ['ADMIN_IDS не задан — доступ к веб-панели только по паролю ADMIN_PASSWORD.']),
        ...(config.adminPassword ? [] : ['ADMIN_PASSWORD не задан — вход в панель из браузера недоступен.']),
      ],
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.description || error?.message || String(error) },
      { status: 500 }
    );
  }
}

export async function GET(req) {
  return runSetup(req, false);
}

export async function POST(req) {
  let drop = false;
  try {
    const url = new URL(req.url);
    drop = url.searchParams.get('drop') === '1';
  } catch {
    /* ignore */
  }
  return runSetup(req, drop);
}

export async function DELETE(req) {
  if (!checkSharedSecret(getRequestSecret(req))) {
    return NextResponse.json({ ok: false, error: 'Неверный секрет.' }, { status: 403 });
  }
  try {
    await removeWebhook();
    return NextResponse.json({ ok: true, webhook: 'removed' });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.description || error?.message || String(error) },
      { status: 500 }
    );
  }
}
