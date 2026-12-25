import { metricsSnapshot } from '@/lib/metrics.ts';
import { NextResponse } from 'next/server';
import { makeSession, serializeSessionCookie } from '@/lib/auth';
import { getConfig, publicSystemInfo, updateSystemConfig } from '@/lib/runtime-config';
import { requireGlobalAdmin, NO_STORE } from '@/lib/api-auth';
import { buildSystemPatch, syncWebhookAfterSave } from '@/lib/system-service';
import { getCronHeartbeat } from '@/lib/ads';
import { getWebhookStatus, localizeWebhookResult, localizeWebhookStatus } from '@/lib/webhook-setup';
import { readJsonBody } from '@/lib/http';
import { errorMessage } from '@/lib/errors';
import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { resolveRequestLocale } from '@/lib/i18n';
import { apiError } from '@/lib/api-response';
import { logger } from '@/lib/logger.ts';

/** Метаданные системы для панели (без секретов). */
export async function handleSystemGet(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req);
  if (error) return error;
  try {
    const config = await getConfig();
    const [rawWebhook, cron] = await Promise.all([getWebhookStatus(), getCronHeartbeat()]);
    const webhook = localizeWebhookStatus(rawWebhook, locale);
    return NextResponse.json(
      {
        ok: true,
        system: { ...publicSystemInfo(config), webhook, cron, serverNow: Date.now() },
        metrics: metricsSnapshot(),
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    logger.error('[system] GET error:', errorMessage(err));
    return apiError(locale, 'api.system.readFailed', undefined, 500);
  }
}

/** Обновление системных настроек (секреты только принимаются, не возвращаются). */
export async function handleSystemPut(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error, session } = await requireGlobalAdmin(req, 'api.globalOnly', { fresh: true });
  if (error) return error;

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return apiError(locale, 'api.expectedJson', undefined, 400);
  }

  const validated = await buildSystemPatch(body);
  if (!validated.ok) {
    return apiError(locale, validated.code, validated.params, 400);
  }

  let result: Awaited<ReturnType<typeof updateSystemConfig>>;
  try {
    result = await updateSystemConfig(validated.patch, {
      updatedBy: session.name,
    });
  } catch (err) {
    logger.error('[system] save error:', errorMessage(err));
    return apiError(locale, 'api.system.saveFailed', undefined, 500);
  }
  if (!result.ok) {
    return apiError(locale, result.code, result.params, 400);
  }

  let freshConfig: AsbRuntimeConfig;
  try {
    freshConfig = await getConfig();
  } catch {
    return apiError(locale, 'api.setup.savedRereadFailed', undefined, 500);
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
