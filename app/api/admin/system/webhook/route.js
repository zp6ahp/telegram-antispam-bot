import { NextResponse } from 'next/server';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { getConfig, publicSystemInfo } from '@/lib/runtime-config';
import { applyWebhook, getWebhookStatus, localizeWebhookStatus, sanitizeTelegramError } from '@/lib/webhook-setup';
import { localizeError } from '@/lib/errors';
import { resolveRequestLocale } from '@/lib/i18n';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Применить вебхук с текущими сохранёнными настройками (токен + секрет вебхука). */
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, '', { fresh: true });
  if (error) return error;

  const config = await getConfig();
  let webhookResult;
  try {
    const r = await applyWebhook();
    webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
  } catch (err) {
    webhookResult = err?.code
      ? { ok: false, code: err.code, params: err.params, message: localizeError(locale, err) }
      : { ok: false, message: sanitizeTelegramError(err, config?.botToken) };
  }
  const webhook = localizeWebhookStatus(await getWebhookStatus(), locale);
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
