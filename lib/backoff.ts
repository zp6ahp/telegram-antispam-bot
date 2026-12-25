/** Экспоненциальная задержка повтора: baseMs * 2^(attempt-1), не больше maxMs. */
export function computeBackoffDelay(attempt: unknown, baseMs: number, maxMs: number): number {
  const n = Math.max(1, Number(attempt) || 1);
  return Math.min(baseMs * 2 ** (n - 1), maxMs);
}
