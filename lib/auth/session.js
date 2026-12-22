import crypto from 'node:crypto';
import { getSessionSigningKey, safeEqualStr } from '../config.js';
import { getConfig, isGlobalAdminInConfig } from '../runtime-config.js';
import { kvGet, kvSet } from '../store.js';

const COOKIE_NAME = 'asb_session';
const SESSION_TTL_SEC = 7 * 24 * 3600;
// Активные сессии кэшируем на секунду, чтобы отзыв из другого инстанса
// применялся с задержкой не более секунды, а не на каждый запрос шёл Redis GET.
const DEFAULT_REVOKE_NEGATIVE_CACHE_TTL_MS = 1000;

function negativeCacheTtlMs() {
  const n = Number(process.env.SESSION_REVOKE_CACHE_TTL_MS);
  if (!Number.isFinite(n)) return DEFAULT_REVOKE_NEGATIVE_CACHE_TTL_MS;
  return Math.min(60000, Math.max(0, n));
}
const revokedCache = new Map();
const MAX_REVOKED_CACHE = 5000;

function setRevokedCache(sid, entry) {
  revokedCache.delete(sid);
  revokedCache.set(sid, entry);
  if (revokedCache.size <= MAX_REVOKED_CACHE) return;
  const now = Date.now();
  for (const [key, value] of revokedCache) {
    if (value.expiresAt <= now) revokedCache.delete(key);
  }
  while (revokedCache.size > MAX_REVOKED_CACHE) {
    const oldest = revokedCache.keys().next().value;
    if (oldest === undefined) break;
    revokedCache.delete(oldest);
  }
}

function hmac(value) {
  return crypto.createHmac('sha256', getSessionSigningKey()).update(value).digest('base64url');
}

// ---------- sessions ----------

export function makeSession({ uid, name, via, authVersion }) {
  return {
    uid: Number(uid) || 0,
    name: name || 'Пользователь',
    via: via || 'telegram',
    av: Number(authVersion) || 1,
    sid: crypto.randomBytes(18).toString('base64url'),
    exp: Date.now() + SESSION_TTL_SEC * 1000,
  };
}

function serializeSession(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function serializeSessionCookie(payload) {
  const token = serializeSession(payload);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Проверяет подписанную cookie-сессию.
 * Права (global) и актуальность версии авторизации вычисляются по текущей
 * конфигурации, а не берутся из cookie — изменение ADMIN_IDS или смена пароля
 * действуют немедленно.
 */
export async function getSession(req, { fresh = false } = {}) {
  const cookies = parseCookies(req.headers.get('cookie'));
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmac(body);
  if (!safeEqualStr(sig, expected)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  if (!payload.exp || payload.exp < Date.now()) return null;

  // Старые cookie без sid не позволяют отозвать сессию — требуем повторный вход.
  if (!payload.sid) return null;

  const cached = fresh ? null : revokedCache.get(payload.sid);
  let revoked = false;
  if (cached && cached.expiresAt > Date.now()) {
    revoked = cached.revoked;
  } else {
    try {
      revoked = Boolean(await kvGet(`session:revoked:${payload.sid}`));
    } catch {
      revoked = false; // хранилище недоступно — подпись и срок действия уже проверены
    }
    if (revoked) {
      const expiresAt = Number(payload.exp) || Date.now() + SESSION_TTL_SEC * 1000;
      setRevokedCache(payload.sid, { revoked: true, expiresAt });
    } else if (!fresh && negativeCacheTtlMs() > 0) {
      setRevokedCache(payload.sid, { revoked: false, expiresAt: Date.now() + negativeCacheTtlMs() });
    }
  }
  if (revoked) return null;

  const config = await getConfig();
  if ((Number(payload.av) || 0) !== Number(config.authVersion || 1)) return null;

  let global = false;
  if (payload.via === 'password') {
    if (!config.adminPasswordSet && !config.envAdminPasswordSet) return null;
    global = true;
  } else {
    global = isGlobalAdminInConfig(config, payload.uid);
  }

  return {
    uid: Number(payload.uid) || 0,
    name: payload.name || 'Пользователь',
    via: payload.via || 'telegram',
    av: payload.av,
    sid: payload.sid,
    exp: payload.exp,
    global,
  };
}

/** Отзывает конкретную сессию (logout) до истечения её срока. */
export async function revokeSession(session) {
  if (!session?.sid) return false;
  const exp = Number(session.exp);
  if (!Number.isFinite(exp)) return false;
  const ttl = Math.max(60, Math.ceil((exp - Date.now()) / 1000));
  if (!Number.isFinite(ttl)) return false;
  await kvSet(`session:revoked:${session.sid}`, '1', ttl);
  setRevokedCache(session.sid, { revoked: true, expiresAt: exp });
  return true;
}
