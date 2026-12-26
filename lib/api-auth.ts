import type { AsbSession } from '@/types/domain.ts';
import { getSession, getRequestSecret, checkSharedSecret } from './auth.ts';
import { resolveRequestLocale } from './i18n/index.ts';
import { apiError } from './api-response.ts';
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
 * Проверяет общий секрет для cron/setup-эндпоинтов (заголовок X-Cron-Secret; также X-Setup-Secret и Authorization: Bearer).
 * Секрет в query-параметрах не принимается.
 */
export async function requireSharedSecret(req: Request): Promise<{ error?: Response }> {
  const secret = getRequestSecret(req);
  if (!(await checkSharedSecret(secret))) {
    return { error: apiError(resolveRequestLocale(req), 'api.forbidden', undefined, 403) };
  }
  incMetric('cron.auth.header');
  return {};
}

export function parseChatId(value: unknown): string | null {
  const s = String(value ?? '');
  return /^-?\d+$/.test(s) ? s : null;
}
