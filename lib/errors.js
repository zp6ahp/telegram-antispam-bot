import { hasMessage, DEFAULT_LOCALE, t } from './i18n/index.js';

/** @typedef {import('./error-codes.js').ApiErrorCode} ApiErrorCode */

/** Ошибка с кодом перевода: текст подставляется только на границе API. */
export class AppError extends Error {
  /** @param {ApiErrorCode|string} code @param {Record<string, unknown>} [params] */
  constructor(code, params = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.params = params;
  }
}

/** Результат-ошибка с кодом перевода (без локализованной строки). */
/** @param {ApiErrorCode|string} code @param {Record<string, unknown>} [params] */
export function errorCode(code, params = {}) {
  return Object.keys(params).length ? { ok: false, code, params } : { ok: false, code };
}

/** Переводит код/AppError/строку в текст для ответа API. */
export function localizeError(locale = DEFAULT_LOCALE, err, fallbackCode = 'api.invalidRequest') {
  if (err && typeof err === 'object' && err.code) {
    const { code, params } = err;
    if (hasMessage(code)) return t(locale, code, params);
    return err.message || String(code);
  }
  if (typeof err === 'string' && hasMessage(err)) return t(locale, err);
  return err ? String(err) : t(locale, fallbackCode);
}
