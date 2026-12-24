import { t, DEFAULT_LOCALE} from '../i18n/index.js';

export function parseAdminIdList(value) {
  let items;
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(/[\s,;]+/);
  else items = [];
  const out = [];
  const seen = new Set();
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

/**
 * Строгий разбор списка ID администраторов из формы/API.
 * @returns {{ok:true, ids:number[]}|{ok:false, error:string}}
 */
export function parseAdminIdsInput(value, locale = DEFAULT_LOCALE) {
  let items;
  if (Array.isArray(value)) {
    items = value.map((v) => String(v ?? '').trim()).filter(Boolean);
  } else if (value === null || value === undefined || typeof value === 'string') {
    items = String(value ?? '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    return { ok: false, error: t(locale, 'api.admin.invalidIds') };
  }
  if (items.length > 100) return { ok: false, error: t(locale, 'api.admin.tooManyIds') };
  for (const item of items) {
    if (!/^\d{1,16}$/.test(item)) {
      return {
        ok: false,
        error: t(locale, 'api.admin.invalidId', { item: item.slice(0, 24) }),
      };
    }
    const n = Number(item);
    if (!Number.isSafeInteger(n) || n <= 0) {
      return { ok: false, error: t(locale, 'api.admin.invalidIdShort', { item: item.slice(0, 24) }) };
    }
  }
  return { ok: true, ids: parseAdminIdList(items) };
}

export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200;
}

// ---------- validation ----------

export function isTelegramTokenFormat(token) {
  return /^\d{5,15}:[A-Za-z0-9_-]{25,}$/.test(String(token || '').trim());
}

/** Возвращает нормализованный URL или '' для пустого значения, null — при ошибке. */
export function normalizeAppUrl(value) {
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
export function normalizeWebhookSecret(value) {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (!/^[A-Za-z0-9_-]{8,256}$/.test(s)) return null;
  return s;
}

export function isAdminId(adminIds, userId) {
  const id = Number(userId);
  return Number.isFinite(id) && Array.isArray(adminIds) && adminIds.includes(id);
}
