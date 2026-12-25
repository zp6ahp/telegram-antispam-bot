export function parseAdminIdList(value: unknown): number[] {
  let items: unknown[];
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(/[\s,;]+/);
  else items = [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of items) {
    if (item === null || item === undefined) continue;
    const s = String(item).trim();
    if (!/^\d{1,16}$/.test(s)) continue;
    const n = Number(s);
    if (!Number.isSafeInteger(n) || n <= 0) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= 100) break;
  }
  return out;
}

export type ParseAdminIdsInputResult =
  | { ok: true; ids: number[] }
  | { ok: false; code: string; params?: Record<string, unknown> };

/** Строгий разбор списка ID администраторов из формы/API. */
export function parseAdminIdsInput(value: unknown): ParseAdminIdsInputResult {
  let items: string[];
  if (Array.isArray(value)) {
    items = value.map((v) => String(v ?? '').trim()).filter(Boolean);
  } else if (value === null || value === undefined || typeof value === 'string') {
    items = String(value ?? '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    return { ok: false, code: 'api.admin.invalidIds' };
  }
  if (items.length > 100) return { ok: false, code: 'api.admin.tooManyIds' };
  for (const item of items) {
    if (!/^\d{1,16}$/.test(item)) {
      return {
        ok: false,
        code: 'api.admin.invalidId',
        params: { item: item.slice(0, 24) },
      };
    }
    const n = Number(item);
    if (!Number.isSafeInteger(n) || n <= 0) {
      return { ok: false, code: 'api.admin.invalidIdShort', params: { item: item.slice(0, 24) } };
    }
  }
  return { ok: true, ids: parseAdminIdList(items) };
}

export function isValidPassword(password: unknown): boolean {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200;
}

export function isTelegramTokenFormat(token: unknown): boolean {
  return /^\d{5,15}:[A-Za-z0-9_-]{25,}$/.test(String(token || '').trim());
}

/** Возвращает нормализованный URL или '' для пустого значения, null — при ошибке. */
export function normalizeAppUrl(value: unknown): string | null {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/[\s"'<>\\]/.test(s)) return null;
  try {
    const url = new URL(s);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** Возвращает нормализованную строку или null при ошибке. */
export function normalizeWebhookSecret(value: unknown): string | null {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (!/^[A-Za-z0-9_-]{8,256}$/.test(s)) return null;
  return s;
}

export function isAdminId(adminIds: unknown, userId: unknown): boolean {
  const id = Number(userId);
  return Number.isFinite(id) && Array.isArray(adminIds) && adminIds.includes(id);
}
