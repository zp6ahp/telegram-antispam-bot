/** Лёгкие in-process метрики (latency/error counters) для structured-логов и админки. */

export interface MetricTiming {
  count: number;
  sum: number;
  min: number;
  max: number;
}

export interface MetricsSnapshot {
  counters: Record<string, number>;
  timings: Record<string, MetricTiming>;
}

const counters = new Map<string, number>();
const timings = new Map<string, MetricTiming>();

export function incMetric(name: string, value = 1): void {
  counters.set(name, (counters.get(name) ?? 0) + value);
}

export function observeMetric(name: string, ms: number): void {
  const duration = Number.isFinite(ms) && ms >= 0 ? ms : 0;
  const cur = timings.get(name);
  if (!cur) {
    timings.set(name, { count: 1, sum: duration, min: duration, max: duration });
    return;
  }
  cur.count++;
  cur.sum += duration;
  if (duration < cur.min) cur.min = duration;
  if (duration > cur.max) cur.max = duration;
}

export function startTimer(name: string): () => number {
  const startedAt = performance.now();
  return () => {
    const elapsed = performance.now() - startedAt;
    observeMetric(name, elapsed);
    return elapsed;
  };
}

export function metricsSnapshot(): MetricsSnapshot {
  const out: MetricsSnapshot = { counters: {}, timings: {} };
  for (const [name, value] of counters) out.counters[name] = value;
  for (const [name, value] of timings) {
    out.timings[name] = {
      count: value.count,
      sum: Math.round(value.sum * 100) / 100,
      min: Math.round(value.min * 100) / 100,
      max: Math.round(value.max * 100) / 100,
    };
  }
  return out;
}

export function resetMetrics(): void {
  counters.clear();
  timings.clear();
}
