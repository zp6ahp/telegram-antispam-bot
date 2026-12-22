import { NextResponse } from 'next/server';
import {
  getSession,
  makeSession,
  serializeSessionCookie,
} from '@/lib/auth';
import {
  getConfig,
  publicSystemInfo,
  updateSystemConfig,
} from '@/lib/runtime-config';
import {
  isTelegramTokenFormat,
  isValidPassword,
  normalizeAppUrl,
  normalizeWebhookSecret,
  parseAdminIdsInput,
} from '@/lib/config';
import { verifyBotToken, applyWebhook, getWebhookStatus } from '@/lib/webhook-setup';
import { getCronHeartbeat } from '@/lib/ads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

async function requireGlobalAdmin(req) {
  const session = await getSession(req);
  if (!session) {
    return {
      error: NextResponse.json({ ok: false, error: 'Не авторизован.' }, { status: 401, headers: NO_STORE }),
    };
  }
  if (!session.global) {
    return {
      error: NextResponse.json(
        { ok: false, error: 'Настройки бота доступны только администраторам бота (ADMIN_IDS или вход по паролю).' },
        { status: 403, headers: NO_STORE }
      ),
    };
  }
  return { session };
}

/**
 * Метаданные системы для панели. Секреты (токен, секреты вебхука/настройки,
 * хэш пароля) НИКОГДА не возвращаются — только флаги «задан» и источник.
 */
export async function GET(req) {
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const config = await getConfig();
    const webhook = await getWebhookStatus();
    const cron = await getCronHeartbeat();
    return NextResponse.json(
      { ok: true, system: { ...publicSystemInfo(config), webhook, cron, serverNow: Date.now() } },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error('[system] GET error:', err?.message || err);
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать настройки. Проверьте подключение хранилища.' },
      { status: 500, headers: NO_STORE }
    );
  }
}

/**
 * Обновление системных настроек. Секретные поля (botToken, webhookSecret,
 * setupSecret, newPassword) только принимаются: пустое значение = «не менять»,
 * в ответе и логах их значения не появляются.
 */
export async function PUT(req) {
  const { error, session } = await requireGlobalAdmin(req);
  if (error) return error;

  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON.' }, { status: 400, headers: NO_STORE });
  }

  const patch = {};

  if (body.adminIds !== undefined) {
    const check = parseAdminIdsInput(body.adminIds);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400, headers: NO_STORE });
    }
    patch.adminIds = check.ids;
  }

  if (body.appUrl !== undefined) {
    const url = normalizeAppUrl(body.appUrl);
    if (url === null) {
      return NextResponse.json(
        { ok: false, error: 'Некорректный адрес приложения. Пример: https://my-bot.vercel.app' },
        { status: 400, headers: NO_STORE }
      );
    }
    patch.appUrl = url;
  }

  if (body.newPassword !== undefined && String(body.newPassword) !== '') {
    if (!isValidPassword(String(body.newPassword))) {
      return NextResponse.json(
        { ok: false, error: 'Пароль должен быть не короче 8 символов.' },
        { status: 400, headers: NO_STORE }
      );
    }
    patch.newPassword = String(body.newPassword);
  }

  if (body.webhookSecret !== undefined && String(body.webhookSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.webhookSecret);
    if (!secret) {
      return NextResponse.json(
        { ok: false, error: 'Секрет вебхука: от 8 до 256 символов, только латиница, цифры, «_» и «-».' },
        { status: 400, headers: NO_STORE }
      );
    }
    patch.webhookSecret = secret;
  }

  if (body.setupSecret !== undefined && String(body.setupSecret).trim() !== '') {
    const secret = normalizeWebhookSecret(body.setupSecret);
    if (!secret) {
      return NextResponse.json(
        { ok: false, error: 'Секрет настройки: от 8 до 256 символов, только латиница, цифры, «_» и «-».' },
        { status: 400, headers: NO_STORE }
      );
    }
    patch.setupSecret = secret;
  }

  if (body.casApiKey !== undefined && String(body.casApiKey).trim() !== '') {
    const key = String(body.casApiKey).trim();
    if (!/^\S{8,200}$/.test(key)) {
      return NextResponse.json(
        { ok: false, error: 'CAS API key: от 8 до 200 символов без пробелов.' },
        { status: 400, headers: NO_STORE }
      );
    }
    patch.casApiKey = key;
  }

  if (body.botToken !== undefined && String(body.botToken).trim() !== '') {
    const token = String(body.botToken).trim();
    if (!isTelegramTokenFormat(token)) {
      return NextResponse.json(
        { ok: false, error: 'Неверный формат токена бота. Пример: 123456789:AA…' },
        { status: 400, headers: NO_STORE }
      );
    }
    const check = await verifyBotToken(token);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400, headers: NO_STORE });
    }
    patch.botToken = token;
    patch.botUsername = check.username;
  }

  let result;
  try {
    result = await updateSystemConfig(patch, { updatedBy: session.name || 'Администратор' });
  } catch (err) {
    console.error('[system] save error:', err?.message || err);
    return NextResponse.json(
      { ok: false, error: 'Не удалось сохранить настройки. Проверьте подключение хранилища.' },
      { status: 500, headers: NO_STORE }
    );
  }
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error || 'Ошибка сохранения.' }, { status: 400, headers: NO_STORE });
  }

  let freshConfig;
  try {
    freshConfig = await getConfig();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Настройки сохранены, но не удалось перечитать конфигурацию.' },
      { status: 500, headers: NO_STORE }
    );
  }

  // Пытаемся сразу применить вебхук, если есть токен и HTTPS-адрес.
  let webhookResult = null;
  if (freshConfig.botToken && body.skipWebhook !== true) {
    try {
      const r = await applyWebhook();
      webhookResult = { ok: true, webhookUrl: r.webhookUrl, webhook: r.webhook };
    } catch (err) {
      webhookResult = {
        ok: false,
        skipped: !/^https:\/\//i.test(freshConfig.appUrl || ''),
        message: String(err?.description || err?.message || err),
      };
    }
  }
  const webhook = webhookResult
    ? webhookResult.ok
      ? { ok: true, expectedUrl: webhookResult.webhookUrl, connected: true, info: webhookResult.webhook, hasSecret: Boolean(freshConfig.webhookSecret) }
      : { ok: false, message: webhookResult.message, skipped: webhookResult.skipped }
    : await getWebhookStatus();

  const res = NextResponse.json(
    {
      ok: true,
      system: { ...publicSystemInfo(freshConfig), webhook },
      webhookResult,
      passwordChanged: Boolean(result.passwordChanged),
    },
    { headers: NO_STORE }
  );

  // После смены пароля выдаём свежую cookie с новой версией авторизации (остальные сессии сгорают).
  if (result.passwordChanged) {
    const freshSession = makeSession({
      uid: session.uid,
      name: session.name,
      via: session.via,
      authVersion: freshConfig.authVersion,
    });
    res.headers.append('Set-Cookie', serializeSessionCookie(freshSession));
  }

  return res;
}
