/** Экспоненциальная задержка повтора: baseMs * 2^(attempt-1), не больше maxMs. */
export function computeBackoffDelay(/** @type {any} */ attempt, /** @type {any} */ baseMs, /** @type {any} */ maxMs) {
  const n = Math.max(1, Number(attempt) || 1);
  return Math.min(baseMs * 2 ** (n - 1), maxMs);
}
