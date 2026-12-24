import { NextResponse } from 'next/server';
import { makeSession, serializeSessionCookie } from '@/lib/auth';
import { getConfig, publicSystemInfo, updateSystemConfig } from '@/lib/runtime-config';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { buildSystemPatch, syncWebhookAfterSave } from '@/lib/system-service';
import { getCronHeartbeat } from '@/lib/ads';
import { getWebhookStatus, localizeWebhookResult, localizeWebhookStatus } from '@/lib/webhook-setup';
import { readJsonBody } from '@/lib/http';
import { resolveRequestLocale, t } from '@/lib/i18n';

/** Метаданные системы для панели (без секретов). */
export async function handleSystemGet(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const config = await getConfig();
    const [rawWebhook, cron] = await Promise.all([getWebhookStatus(), getCronHeartbeat()]);
    const webhook = localizeWebhookStatus(rawWebhook, locale);
    return NextResponse.json(
      { ok: true, system: { ...publicSystemInfo(config), webhook, cron, serverNow: Date.now() } },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error('[system] GET error:', err?.message || err);
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.system.readFailed') },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** Обновление системных настроек (секреты только принимаются, не возвращаются). */
export async function handleSystemPut(req) {
  const locale = resolveRequestLocale(req);
  const { error, session } = await requireGlobalAdmin(req, undefined, { fresh: true });
  if (error) return error;

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.expectedJson') },
      { status: 400, headers: NO_STORE }
    );
  }

  const validated = await buildSystemPatch(body);
  if (!validated.ok) {
    return NextResponse.json(
      { ok: false, error: t(locale, validated.code, validated.params) },
      { status: 400, headers: NO_STORE }
    );
  }

  let result;
  try {
    result = await updateSystemConfig(validated.patch, {
      updatedBy: session.name || t(locale, 'api.roleAdmin'),
    });
  } catch (err) {
    console.error('[system] save error:', err?.message || err);
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.system.saveFailed') },
      { status: 500, headers: NO_STORE }
    );
  }
  if (!result.ok) {
    const message = result.code ? t(locale, result.code, result.params) : result.error || t(locale, 'api.system.saveError');
    return NextResponse.json(
      { ok: false, error: message },
      { status: 400, headers: NO_STORE }
    );
  }

  let freshConfig;
  try {
    freshConfig = await getConfig();
  } catch {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.setup.savedRereadFailed') },
      { status: 500, headers: NO_STORE }
    );
  }

  const synced = await syncWebhookAfterSave(freshConfig, {
    skipWebhook: body.skipWebhook === true,
  });
  const webhookResult = localizeWebhookResult(synced.webhookResult, locale);
  const webhook = localizeWebhookStatus(synced.webhook, locale);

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
