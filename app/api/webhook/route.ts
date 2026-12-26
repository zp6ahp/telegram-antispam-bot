import { incMetric, startTimer } from '../../../lib/metrics.ts';
import { getConfig } from '../../../lib/runtime-config.ts';
import { safeEqualStr } from '../../../lib/config.ts';
import { handleUpdate } from '../../../lib/bot.ts';
import type { Update } from 'grammy/types';
import { NO_STORE, readJsonBody } from '../../../lib/http.ts';
import { errorMessage } from '../../../lib/errors.ts';
import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { logger } from '../../../lib/logger.ts';
import { reportWebhookError } from '../../../lib/observability.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  let config: AsbRuntimeConfig;
  try {
    config = await getConfig();
  } catch (error) {
    logger.error('[webhook] config error:', errorMessage(error));
    return new Response('service unavailable', { status: 503 });
  }

  // Fail-closed: без настроенного секрета вебхук не принимает обновления.
  if (!config.webhookSecret) {
    logger.error('[webhook] rejected: webhook secret is not configured');
    return new Response('webhook secret is not configured', { status: 503 });
  }
  const got = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!safeEqualStr(got, config.webhookSecret)) {
    return new Response('forbidden', { status: 403 });
  }

  const update = await readJsonBody<Update>(request);
  if (!update) {
    return Response.json({ ok: true }, { headers: NO_STORE });
  }

  if (!config.botToken) {
    // Токен ещё не настроен в панели — подтверждаем получение, чтобы Telegram не копил ретраи.
    return Response.json({ ok: true, configured: false }, { headers: NO_STORE });
  }

  incMetric('webhook.updates');
  const stopTimer = startTimer('webhook.update_ms');
  try {
    await handleUpdate(update);
    stopTimer();
  } catch (error) {
    // Логируем только описание ошибки: грамМатические ошибки не содержат токен.
    incMetric('webhook.errors');
    const durationMs = Math.round(stopTimer() * 100) / 100;
    logger.error('[webhook] error', { error: errorMessage(error), durationMs });
    await reportWebhookError(error);
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}

export async function GET() {
  return Response.json({ ok: true, service: 'telegram-antispam-bot' }, { headers: NO_STORE });
}
