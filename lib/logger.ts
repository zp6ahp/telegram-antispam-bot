import { errorMessage } from './errors.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET_KEY_RE = /(token|secret|password|authorization|cookie|api[-_]?key|credential)/i;
const MAX_STRING = 500;
const MAX_DEPTH = 4;

function currentLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') return raw;
  return 'info';
}

function redactString(value: string): string {
  return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
}

/** Рекурсивно редактирует секретные поля и обрезает слишком длинные строки. */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function') return '[function]';
  if (typeof value !== 'object') return String(value);
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message), stack: value.stack ? redactString(value.stack) : undefined };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redact(item, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    out[key] = SECRET_KEY_RE.test(key) ? '[redacted]' : redact(item, depth + 1, seen);
  }
  return out;
}

function emit(level: LogLevel, args: unknown[]): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[currentLevel()]) return;
  const [first, ...rest] = args;
  const msg =
    typeof first === 'string'
      ? first
      : first instanceof Error
        ? `${first.name}: ${first.message}`
        : errorMessage(first);
  let fields: unknown;
  if (rest.length === 1 && rest[0] && typeof rest[0] === 'object' && !Array.isArray(rest[0]) && !(rest[0] instanceof Error)) {
    fields = redact(rest[0]);
  } else if (rest.length) {
    fields = { details: redact(rest) };
  }
  const entry: Record<string, unknown> = { ts: new Date().toISOString(), level, msg };
  if (fields !== undefined) entry.fields = fields;
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else if (level === 'debug') console.debug(line);
  else console.log(line);
}

export const logger = {
  debug: (...args: unknown[]): void => emit('debug', args),
  info: (...args: unknown[]): void => emit('info', args),
  warn: (...args: unknown[]): void => emit('warn', args),
  error: (...args: unknown[]): void => emit('error', args),
};
