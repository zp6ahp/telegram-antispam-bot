import { NextResponse } from 'next/server';
import {
  getConfig,
  isSetupRequired,
  initFirstConfig,
} from '@/lib/runtime-config';
import {
  getFirstRunPassword,
  isValidPassword,
  parseAdminIdsInput,
  safeEqualStr,
} from '@/lib/config';
import { verifyBotToken, applyWebhook } from '@/lib/webhook-setup';
import { makeSession, serializeSessionCookie, publicUser } from '@/lib/auth';
import { kvExpire, kvGet, kvIncr } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_ATTEMPTS = 20;
const WINDOW_SEC = 600;

/**
 * Первичная настройка панели. Доступна только пока не настроен ни один способ входа.
 * Ключ конфигурации занимается атомарно (SET NX), поэтому два одновременных
 * запроса не смогут оба создать владельца.
 */
export async function POST(req) {
  const config = await getConfig();
  if (!isSetupRequired(config)) {
    return NextResponse.json(
      { ok: false, error: 'Панель уже настроена. Войдите с паролем.' },
      { status: 409, headers: NO_STORE }
    );
  }

  const ip =
    (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  const rateKey = `setuprate:${ip}`;
  try {
    const n = await kvIncr(rateKey);
    if (n === 1) await kvExpire(rateKey, WINDOW_SEC);
    if (n > MAX_ATTEMPTS) {
      return NextResponse.json(
        { ok: false, error: 'Слишком много попыток настройки. Повторите позже.' },
        { status: 429, headers: NO_STORE }
      );
    }
  } catch {
    /* ignore */
  }

  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON.' }, { status: 400, headers: NO_STORE });
  }

  // Код первого входа: по умолчанию 2468 (FIRST_RUN_PASSWORD → SETUP_SECRET/CRON_SECRET → 2468).
  const requiredCode = getFirstRunPassword();
  const providedCode = String(body.setupCode ?? '').trim();
  if (!safeEqualStr(providedCode, requiredCode)) {
    return NextResponse.json(
      { ok: false, error: 'Неверный код первого входа.' },
      { status: 403, headers: NO_STORE }
    );
  }

  const password = String(body.password || '');
  if (!isValidPassword(password)) {
    return NextResponse.json(
      { ok: false, error: 'Пароль должен быть не короче 8 символов.' },
      { status: 400, headers: NO_STORE }
    );
  }

  const idsCheck = parseAdminIdsInput(body.adminIds ?? '');
  if (!idsCheck.ok) {
    return NextResponse.json({ ok: false, error: idsCheck.error }, { status: 400, headers: NO_STORE });
  }

  let botToken = '';
  let botUsername = '';
  let botId = 0;
  const rawToken = String(body.botToken || '').trim();
  if (rawToken) {
    const check = await verifyBotToken(rawToken);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400, headers: NO_STORE });
    }
    botToken = rawToken;
    botUsername = check.username;
    botId = check.botId;
  }

  let created;
  try {
    created = await initFirstConfig({
      password,
      adminIds: idsCheck.ids,
      botToken,
      botUsername,
      botId,
      updatedBy: 'Первичная настройка',
    });
  } catch (error) {
    console.error('[setup/init] save error:', error?.message || error);
    return NextResponse.json(
      { ok: false, error: 'Не удалось сохранить настройки. Проверьте подключение Redis.' },
      { status: 500, headers: NO_STORE }
    );
  }
  if (!created.ok) {
    return NextResponse.json({ ok: false, error: created.error }, { status: 409, headers: NO_STORE });
  }

  const freshConfig = await getConfig();
  let webhookResult;
  if (freshConfig.botToken) {
    try {
      const r = await applyWebhook();
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (error) {
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        message: String(error?.description || error?.message || error),
      };
    }
  } else {
    webhookResult = {
      ok: false,
      skipped: true,
      message: 'Токен бота не указан — добавьте его в разделе «Настройки бота».',
    };
  }

  const session = makeSession({
    uid: 0,
    name: 'Администратор',
    via: 'password',
    authVersion: freshConfig.authVersion,
  });
  const res = NextResponse.json(
    { ok: true, user: publicUser({ ...session, global: true }), webhookResult },
    { headers: NO_STORE }
  );
  res.headers.append('Set-Cookie', serializeSessionCookie(session));
  return res;
}
