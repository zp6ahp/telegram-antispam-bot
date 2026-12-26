import type { AsbSession } from '@/types/domain.ts';
import { getSession, getRequestSecret, checkSharedSecret } from './auth.ts';
import { resolveRequestLocale } from './i18n/index.ts';
import { apiError } from './api-response.ts';
import { logger } from './logger.ts';
import { incMetric } from './metrics.ts';

export { NO_STORE } from './http.ts';

export type SessionAuthResult =
  | { session: AsbSession; error?: undefined }
  | { session?: undefined; error: Response };

/** Требует авторизованную сессию. */
export async function requireSession(
  req: Request,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<SessionAuthResult> {
  const session = await getSession(req, { fresh });
  if (!session) {
    return { error: apiError(resolveRequestLocale(req), 'api.unauthorized', undefined, 401) };
  }
  return { session };
}

/** Требует глобального администратора бота (ADMIN_IDS / пароль). Код ошибки переводится здесь же. */
export async function requireGlobalAdmin(
  req: Request,
  code = 'api.globalOnly',
  { fresh = false }: { fresh?: boolean } = {}
): Promise<SessionAuthResult> {
  const { session, error } = await requireSession(req, { fresh });
  if (error) return { error };
  if (!session.global) {
    return { error: apiError(resolveRequestLocale(req), code || 'api.globalOnly', undefined, 403) };
  }
  return { session };
}

/**
 * Проверяет общий секрет для cron/setup-эндпоинтов (Authorization: Bearer или X-Cron-Secret/X-Setup-Secret).
 * allowLegacyQuery временно принимает ?secret= для уже настроенных cron-job.org заданий;
 * отключается переменной CRON_LEGACY_QUERY=0.
 */
export async function requireSharedSecret(
  req: Request,
  { allowLegacyQuery = false }: { allowLegacyQuery?: boolean } = {}
): Promise<{ error?: Response; legacy?: boolean }> {
  let secret = getRequestSecret(req);
  let legacyQuery = false;
  if (!secret && allowLegacyQuery && process.env.CRON_LEGACY_QUERY !== '0') {
    try {
      secret = new URL(req.url).searchParams.get('secret') || '';
      legacyQuery = Boolean(secret);
    } catch {
      secret = '';
    }
  }
  if (!(await checkSharedSecret(secret))) {
    return { error: apiError(resolveRequestLocale(req), 'api.forbidden', undefined, 403) };
  }
  incMetric(legacyQuery ? 'cron.auth.legacy' : 'cron.auth.header');
  if (legacyQuery) {
    logger.warn('[cron] deprecated ?secret= query auth used; migrate to POST + Authorization: Bearer / X-Cron-Secret header');
  }
  return { legacy: legacyQuery };
}

export function parseChatId(value: unknown): string | null {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}
