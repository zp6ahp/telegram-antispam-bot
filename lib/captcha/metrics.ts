import { kvGet, kvIncr, kvExpire } from '../store.ts';

export const CAPTCHA_METRICS_TTL_SEC = 7 * 24 * 3600;

interface CaptchaCleanupMetrics {
  published: number;
  consumed: number;
  [key: string]: number;
}

const metrics: CaptchaCleanupMetrics = globalThis.__asbCaptchaCleanupMetrics ?? { published: 0, consumed: 0 };
if (!globalThis.__asbCaptchaCleanupMetrics) globalThis.__asbCaptchaCleanupMetrics = metrics;

function distributedEnabled(): boolean {
  return process.env.CAPTCHA_CLEANUP_DISTRIBUTED === '1';
}

/** Ключ суточного бакета метрик (автоматическая ротация по дате + TTL 7 дней). */
export function captchaMetricsKey(kind: string, now = Date.now()): string {
  const day = new Date(now).toISOString().slice(0, 10);
  return `captcha:cleanup:metrics:${day}:${kind}`;
}

export function getCaptchaCleanupMetrics(): { published: number; consumed: number } {
  return { published: metrics.published, consumed: metrics.consumed };
}

export function resetCaptchaCleanupMetrics(): void {
  metrics.published = 0;
  metrics.consumed = 0;
}

/** Увеличивает локальный счётчик и (в распределённом режиме) суточный Redis-счётчик. */
export async function recordCaptchaCleanupMetric(kind: string): Promise<number> {
  if (kind === 'published' || kind === 'consumed') metrics[kind]++;
  const local = metrics[kind] || 0;
  if (!distributedEnabled()) return local;
  try {
    const key = captchaMetricsKey(kind);
    await kvIncr(key);
    await kvExpire(key, CAPTCHA_METRICS_TTL_SEC);
  } catch {
    /* ignore metrics write failure */
  }
  return local;
}

/** Читает метрики: в распределённом режиме — из суточных Redis-счётчиков, иначе локальные. */
export async function readCaptchaCleanupMetrics(): Promise<{ published: number; consumed: number }> {
  if (!distributedEnabled()) return getCaptchaCleanupMetrics();
  try {
    const [published, consumed] = await Promise.all([
      kvGet(captchaMetricsKey('published')),
      kvGet(captchaMetricsKey('consumed')),
    ]);
    return { published: Number(published) || 0, consumed: Number(consumed) || 0 };
  } catch {
    return getCaptchaCleanupMetrics();
  }
}
