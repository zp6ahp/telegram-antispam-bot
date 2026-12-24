import { NextResponse } from 'next/server';
import { t } from './i18n/index.js';
import { NO_STORE } from './http.js';

/** Тело ошибки API: код переводится на границе API, code остаётся для клиентов и тестов. */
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
 * @param {string} code ключ словаря (api.*)
 * @param {object} [params] параметры интерполяции
 * @param {number} [status=400] HTTP-статус
 * @param {object} [extra] дополнительные поля ответа
 */
export function apiError(locale, code, params = undefined, status = 400, extra = {}) {
  return NextResponse.json(
    { ...apiErrorPayload(locale, code, params), ...extra },
    { status, headers: NO_STORE }
  );
}
