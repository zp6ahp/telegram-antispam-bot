import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getConfig, publicSystemInfo } from '@/lib/runtime-config';
import { applyWebhook, getWebhookStatus } from '@/lib/webhook-setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Применить вебхук с текущими сохранёнными настройками (токен + секрет вебхука). */
export async function POST(req) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE });
  }
  if (!session.global) {
    return NextResponse.json(
      { ok: false, error: 'Действие доступно только администраторам бота.' },
      { status: 403, headers: NO_STORE }
    );
  }

  const config = await getConfig();
  let webhookResult;
  try {
    const r = await applyWebhook();
    webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
  } catch (error) {
    webhookResult = { ok: false, message: String(error?.description || error?.message || error) };
  }
  const webhook = await getWebhookStatus();
  const freshConfig = await getConfig();

  return NextResponse.json(
    {
      ok: webhookResult.ok,
      error: webhookResult.ok ? undefined : webhookResult.message,
      webhookResult,
      system: { ...publicSystemInfo(freshConfig || config), webhook },
    },
    { status: webhookResult.ok ? 200 : 400, headers: NO_STORE }
  );
}
