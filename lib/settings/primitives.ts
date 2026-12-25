export function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1' || value === 'on') return true;
  if (value === 'false' || value === 0 || value === '0' || value === 'off') return false;
  return fallback;
}

function toNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function toInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(toNum(value, min, max, fallback));
}

export function toStr(value: unknown, fallback: string, maxLen = 4000): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/\r\n/g, '\n').slice(0, maxLen);
}

export function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

export interface ToListOptions {
  max?: number;
  map?: (value: string) => string;
}

export function toList(
  value: unknown,
  { max = 500, map = (s: string) => s.trim() }: ToListOptions = {}
): string[] {
  let arr: unknown[];
  if (Array.isArray(value)) arr = value;
  else if (typeof value === 'string') arr = value.split(/[\n,;]+/);
  else arr = [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    if (item === null || item === undefined) continue;
    let s = String(item).trim();
    if (!s) continue;
    s = map(s);
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}
