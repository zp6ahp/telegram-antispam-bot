import { computeBackoffDelay } from '../backoff.ts';

export const CAPTCHA_RETRY_BASE_MS = 60 * 1000;
export const CAPTCHA_RETRY_MAX_MS = 30 * 60 * 1000;
export const CAPTCHA_MAX_RETRY_ATTEMPTS = 5;

/** Экспоненциальная задержка повтора для капчи. */
/** @param {number} attempts @returns {number} */
export function captchaRetryDelay(attempts) {
  return computeBackoffDelay(attempts, CAPTCHA_RETRY_BASE_MS, CAPTCHA_RETRY_MAX_MS);
}

/** Создаёт запись капчи с увеличенным числом попыток и retryAfter. */
/** @param {AsbCaptchaRecord} rec @param {number} attempts @param {number} [now] @returns {AsbCaptchaRecord} */
export function buildRetryCaptchaRecord(rec, attempts, now = Date.now()) {
  return { ...rec, attempts, retryAfter: now + captchaRetryDelay(attempts) };
}
