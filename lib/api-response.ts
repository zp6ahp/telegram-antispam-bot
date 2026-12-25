import { NextResponse } from 'next/server';
import { t } from './i18n/index.ts';
import { NO_STORE } from './http.ts';
import type { ApiErrorBody, ApiErrorCode } from './error-codes.ts';

/**
 * Тело ошибки API: код переводится на границе API, code остаётся для клиентов и тестов.
 */
export function apiErrorPayload(
  locale: string,
  code: ApiErrorCode | string,
  params?: Record<string, unknown>
): ApiErrorBody {
  const message =
    params && typeof params === 'object' && Object.keys(params).length
      ? t(locale, code, params)
      : t(locale, code);
  return { ok: false, code, error: message };
}

/**
 * Единый ответ об ошибке API.
 */
export function apiError(
  locale: string,
  code: ApiErrorCode | string,
  params?: Record<string, unknown>,
  status = 400,
  extra: Record<string, unknown> = {}
) {
  return NextResponse.json(
    { ...apiErrorPayload(locale, code, params), ...extra },
    { status, headers: NO_STORE }
  );
}
