import { NextResponse } from 'next/server';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { getConfig, publicSystemInfo } from '@/lib/runtime-config';
import { applyWebhook, getWebhookStatus, localizeWebhookStatus, sanitizeTelegramError } from '@/lib/webhook-setup';
import { localizeError } from '@/lib/errors';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Применить вебхук с текущими сохранёнными настройками (токен + секрет вебхука). */
/** @param {Request} req */
export async function POST(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.globalOnly', { fresh: true });
  if (error) return error;

  const config = await getConfig();
  type WebhookApplyResult =
    | { ok: true; webhookUrl: string; webhook: Awaited<ReturnType<typeof applyWebhook>>['webhook'] }
    | { ok: false; code: string; params?: Record<string, unknown>; message: string };
  let webhookResult: WebhookApplyResult;
  try {
    const r = await applyWebhook();
    webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
  } catch (err) {
    const e = err && typeof err === 'object' ? (err as { code?: string; params?: Record<string, unknown> }) : {};
    if (e.code) {
      webhookResult = { ok: false, code: e.code, params: e.params, message: localizeError(locale, err) };
    } else {
      const desc = sanitizeTelegramError(err, config.botToken);
      const codeErr = { code: 'api.webhook.apiError', params: { desc } };
      webhookResult = { ok: false, ...codeErr, message: localizeError(locale, codeErr) };
    }
  }
  const webhook = localizeWebhookStatus(await getWebhookStatus(), locale);
  const freshConfig = await getConfig();
  const system = { ...publicSystemInfo(freshConfig), webhook };

  if (webhookResult.ok) {
    return NextResponse.json({ ok: true, webhookResult, system }, { headers: NO_STORE });
  }
  return apiError(locale, webhookResult.code, webhookResult.params, 400, { webhookResult, system });
}
