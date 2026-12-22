import { NextResponse } from 'next/server';
import {
  makeSession,
  serializeSessionCookie,
} from '@/lib/auth';
import {
  getConfig,
  publicSystemInfo,
  updateSystemConfig,
} from '@/lib/runtime-config';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { buildSystemPatch, syncWebhookAfterSave } from '@/lib/system-service';
import { getCronHeartbeat } from '@/lib/ads';
import { getWebhookStatus } from '@/lib/webhook-setup';
import { readJsonBody } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Метаданные системы для панели. Секреты (токен, секреты вебхука/настройки,
 * хэш пароля) НИКОГДА не возвращаются — только флаги «задан» и источник.
 */
export async function GET(req) {
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const config = await getConfig();
    const [webhook, cron] = await Promise.all([getWebhookStatus(), getCronHeartbeat()]);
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
 * Обновление системных настроек. Секретные поля только принимаются:
 * пустое значение = «не менять», в ответе и логах их значения не появляются.
 */
export async function PUT(req) {
  const { error, session } = await requireGlobalAdmin(req, undefined, { fresh: true });
  if (error) return error;

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON.' }, { status: 400, headers: NO_STORE });
  }

  const validated = await buildSystemPatch(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers: NO_STORE });
  }

  let result;
  try {
    result = await updateSystemConfig(validated.patch, { updatedBy: session.name || 'Администратор' });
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

  const { webhookResult, webhook } = await syncWebhookAfterSave(freshConfig, {
    skipWebhook: body.skipWebhook === true,
  });

  const res = NextResponse.json(
    {
      ok: true,
      system: { ...publicSystemInfo(freshConfig), webhook },
      webhookResult,
      passwordChanged: Boolean(result.passwordChanged),
      secretsReset: Boolean(result.secretsReset),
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
