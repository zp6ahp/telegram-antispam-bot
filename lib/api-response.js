// @ts-check
import { NextResponse } from 'next/server';
import { t } from './i18n/index.js';
import { NO_STORE } from './http.ts';

/**
 * @typedef {import('./error-codes.js').ApiErrorCode} ApiErrorCode
 * @typedef {import('./error-codes.js').ApiErrorBody} ApiErrorBody
 */

/**
 * Тело ошибки API: код переводится на границе API, code остаётся для клиентов и тестов.
 * @param {string} locale
 * @param {ApiErrorCode|string} code
 * @param {Record<string, unknown>} [params]
 * @returns {ApiErrorBody}
 */
export function apiErrorPayload(locale, code, params = undefined) {
  const message =
    params && typeof params === 'object' && Object.keys(params).length
      ? t(locale, code, params)
      : t(locale, code);
  return { ok: false, code, error: message };
}

/**
 * Единый ответ об ошибке API.
 * @param {string} locale локаль запроса
 * @param {ApiErrorCode|string} code ключ словаря (api.*)
 * @param {Record<string, unknown>} [params] параметры интерполяции
 * @param {number} [status=400] HTTP-статус
 * @param {Record<string, unknown>} [extra] дополнительные поля ответа
 */
export function apiError(locale, code, params = undefined, status = 400, extra = {}) {
  return NextResponse.json(
    { ...apiErrorPayload(locale, code, params), ...extra },
    { status, headers: NO_STORE }
  );
}
