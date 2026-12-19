import { NextResponse } from 'next/server';
import { getRequestSecret, checkSharedSecret } from '@/lib/auth';
import { applyWebhook, removeWebhook } from '@/lib/webhook-setup';
import { getConfig } from '@/lib/runtime-config';
import { storageConfigured } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

async function runSetup(req, dropPendingUpdates) {
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Неверный секрет. Передайте ?secret=SETUP_SECRET (или Authorization: Bearer <SETUP_SECRET>). Секрет настраивается в админке: «Настройки бота» → «Секрет настройки».',
      },
      { status: 403, headers: NO_STORE }
    );
  }
  try {
    const config = await getConfig();
    const result = await applyWebhook({ dropPendingUpdates });
    const redis = storageConfigured();
    return NextResponse.json(
      {
        ok: true,
        ...result,
        storage: redis ? 'redis' : 'memory',
        warnings: [
          ...(redis
            ? []
            : ['Redis не настроен: данные не будут сохраняться на Vercel. Подключите Upstash Redis / Vercel KV.']),
          ...(config.sources.botToken === 'none'
            ? ['Токен бота не задан. Укажите его в админке: «Настройки бота».']
            : []),
        ],
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.description || error?.message || String(error) },
      { status: 500, headers: NO_STORE }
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
  if (!(await checkSharedSecret(getRequestSecret(req)))) {
    return NextResponse.json({ ok: false, error: 'Неверный секрет.' }, { status: 403, headers: NO_STORE });
  }
  try {
    await removeWebhook();
    return NextResponse.json({ ok: true, webhook: 'removed' }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.description || error?.message || String(error) },
      { status: 500, headers: NO_STORE }
    );
  }
}
