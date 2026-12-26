import { errorMessage } from './errors.ts';
import { metricsSnapshot } from './metrics.ts';
import { logger } from './logger.ts';

export function observabilitySinkConfigured(): boolean {
  return Boolean((process.env.OBSERVABILITY_WEBHOOK_URL || '').trim());
}

/** Отправляет структурированное событие во внешний приёмник (если задан OBSERVABILITY_WEBHOOK_URL). */
export async function sendObservability(event: Record<string, unknown>): Promise<boolean> {
  const url = (process.env.OBSERVABILITY_WEBHOOK_URL || '').trim();
  if (!url) return false;
  const token = (process.env.OBSERVABILITY_TOKEN || '').trim();
  const timeoutMs = Math.max(500, Number(process.env.OBSERVABILITY_TIMEOUT_MS || 2500));
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        source: 'telegram-antispam-bot',
        env: process.env.VERCEL_ENV || process.env.NODE_ENV || 'unknown',
        ts: new Date().toISOString(),
        ...event,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch (error) {
    logger.warn('[observability] sink failed:', errorMessage(error));
    return false;
  }
}

/** Отправляет снимок in-process метрик (вызывается из cron-маршрутов раз в минуту). */
export async function flushObservabilityMetrics(extra: Record<string, unknown> = {}): Promise<boolean> {
  return sendObservability({ type: 'metrics', metrics: metricsSnapshot(), ...extra });
}

let webhookErrorTimestamps: number[] = [];
let lastWebhookAlertAt = 0;
let lastCronAlertAt = 0;

/** Фиксирует ошибку вебхука; при превышении порога за окно отправляет алерт (с cooldown). */
export async function reportWebhookError(error: unknown, now = Date.now()): Promise<boolean> {
  const windowMs = Math.max(1000, Number(process.env.ALERT_WEBHOOK_WINDOW_MS || 60000));
  const threshold = Math.max(1, Number(process.env.ALERT_WEBHOOK_ERRORS || 10));
  webhookErrorTimestamps = webhookErrorTimestamps.filter((t) => now - t <= windowMs);
  webhookErrorTimestamps.push(now);
  if (webhookErrorTimestamps.length < threshold) return false;
  if (lastWebhookAlertAt && now - lastWebhookAlertAt < windowMs) return false;
  lastWebhookAlertAt = now;
  const event = {
    type: 'alert',
    alert: 'webhook_errors_spike',
    errors: webhookErrorTimestamps.length,
    windowMs,
    threshold,
    error: errorMessage(error).slice(0, 300),
    metrics: metricsSnapshot(),
  };
  logger.error('[alert] webhook errors spike', event);
  await sendObservability(event);
  return true;
}

/** Алерт по устаревшему/упавшему cron-heartbeat (вызывается из /api/health, cooldown по умолчанию 5 мин). */
export async function reportCronHealthAlert(
  cron: { stale: boolean; lastOk: boolean | null; ageMs: number | null; runs: number },
  now = Date.now()
): Promise<boolean> {
  if (!cron.stale && cron.lastOk !== false) return false;
  const cooldownMs = Math.max(10000, Number(process.env.ALERT_CRON_COOLDOWN_MS || 300000));
  if (lastCronAlertAt && now - lastCronAlertAt < cooldownMs) return false;
  lastCronAlertAt = now;
  const event = {
    type: 'alert',
    alert: 'cron_heartbeat_stale',
    cronStale: cron.stale,
    lastOk: cron.lastOk,
    ageMs: cron.ageMs,
    runs: cron.runs,
    metrics: metricsSnapshot(),
  };
  logger.error('[alert] cron heartbeat stale or failed', event);
  await sendObservability(event);
  return true;
}

export function resetObservabilityStateForTests(): void {
  webhookErrorTimestamps = [];
  lastWebhookAlertAt = 0;
  lastCronAlertAt = 0;
}
