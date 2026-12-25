import { hasMessage, DEFAULT_LOCALE, t } from './i18n/index.ts';
import type { ApiErrorCode } from './error-codes.ts';

/** Ошибка с кодом перевода: текст подставляется только на границе API. */
export class AppError extends Error {
  code: string;
  params: Record<string, unknown>;

  constructor(code: ApiErrorCode | string, params: Record<string, unknown> = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.params = params;
  }
}

/** Извлекает человекочитаемое сообщение из неизвестной ошибки. */
export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { description?: unknown; message?: unknown };
    if (e.description) return String(e.description);
    if (e.message) return String(e.message);
  }
  return String(error);
}

/** Результат-ошибка с кодом перевода (без локализованной строки). */
export function errorCode(code: ApiErrorCode | string, params: Record<string, unknown> = {}) {
  return Object.keys(params).length ? { ok: false as const, code, params } : { ok: false as const, code };
}

/**
 * Переводит код/AppError/строку в текст для ответа API.
 */
export function localizeError(
  locale = DEFAULT_LOCALE,
  err?: unknown,
  fallbackCode = 'api.invalidRequest'
): string {
  if (err && typeof err === 'object') {
    const e = err as { code?: string; params?: Record<string, unknown>; message?: string };
    if (e.code) {
      if (hasMessage(e.code)) return t(locale, e.code, e.params);
      return e.message || String(e.code);
    }
  }
  if (typeof err === 'string' && hasMessage(err)) return t(locale, err);
  return err ? String(err) : t(locale, fallbackCode);
}
