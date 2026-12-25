// @ts-check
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
export async function POST(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.globalOnly', { fresh: true });
  if (error) return error;

  const config = await getConfig();
  let webhookResult;
  try {
    const r = await applyWebhook();
    webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
  } catch (err) {
    const e = /** @type {any} */ (err);
    if (e?.code) {
      webhookResult = { ok: false, code: e.code, params: e.params, message: localizeError(locale, e) };
    } else {
      const desc = sanitizeTelegramError(e, config.botToken);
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
