import crypto from 'node:crypto';
import { getSessionSigningKey, safeEqualStr } from '../config.js';
import { DEFAULT_LOCALE, t } from '../i18n/index.js';

export const COOKIE_NAME = 'asb_session';
export const SESSION_TTL_SEC = 7 * 24 * 3600;

export function hmac(value) {
  return crypto.createHmac('sha256', getSessionSigningKey()).update(value).digest('base64url');
}

// ---------- sessions ----------

export function makeSession({ uid, name, via, authVersion }) {
  return {
    uid: Number(uid) || 0,
    name: name || t(DEFAULT_LOCALE, 'common.user'),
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
 * Проверяет подпись/срок/sid cookie-токена и возвращает payload либо null.
 * Старые cookie без sid не позволяют отозвать сессию — отклоняются.
 */
export function readSessionPayload(token) {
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
  if (!payload.sid) return null;
  return payload;
}
