import { getConfig } from '../../../lib/runtime-config.ts';
import { safeEqualStr } from '../../../lib/config.ts';
import { handleUpdate } from '../../../lib/bot.ts';
import type { Update } from 'grammy/types';
import { NO_STORE, readJsonBody } from '../../../lib/http.ts';
import { errorMessage } from '../../../lib/errors.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';


/** @param {Request} request */
export async function POST(request: Request) {
  let config;
  try {
    config = await getConfig();
  } catch (error) {
    console.error('[webhook] config error:', errorMessage(error));
    return new Response('service unavailable', { status: 503 });
  }

  // Fail-closed: без настроенного секрета вебхук не принимает обновления.
  if (!config.webhookSecret) {
    console.error('[webhook] rejected: webhook secret is not configured');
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

  try {
    await handleUpdate(update);
  } catch (error) {
    // Логируем только описание ошибки: грамМатические ошибки не содержат токен.
    console.error('[webhook] error:', errorMessage(error));
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}

export async function GET() {
  return Response.json({ ok: true, service: 'telegram-antispam-bot' }, { headers: NO_STORE });
}
