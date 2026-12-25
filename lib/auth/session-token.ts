import type { AsbSession } from '@/types/domain.ts';
import crypto from 'node:crypto';
import { getSessionSigningKey, safeEqualStr } from '../config.ts';
import { DEFAULT_LOCALE, t } from '../i18n/index.ts';

export const COOKIE_NAME = 'asb_session';
export const SESSION_TTL_SEC = 7 * 24 * 3600;

export interface MakeSessionInput {
  uid?: number | string | null;
  name?: string | null;
  via?: string | null;
  authVersion?: number | string | null;
}

export function hmac(value: string): string {
  return crypto.createHmac('sha256', getSessionSigningKey()).update(value).digest('base64url');
}

export function makeSession({ uid, name, via, authVersion }: MakeSessionInput): AsbSession {
  return {
    uid: Number(uid) || 0,
    name: name || t(DEFAULT_LOCALE, 'common.user'),
    via: via || 'telegram',
    av: Number(authVersion) || 1,
    sid: crypto.randomBytes(18).toString('base64url'),
    exp: Date.now() + SESSION_TTL_SEC * 1000,
  };
}

function serializeSession(payload: AsbSession): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = hmac(body);
  return `${body}.${sig}`;
}

// В production cookie всегда Secure; ASB_INSECURE_COOKIES=1 — только для локальных E2E
// (Next start работает в production-режиме, а WebKit не отправляет Secure-cookie по http://127.0.0.1).
function sessionCookieSecureFlag(): string {
  const insecureForTests = process.env.ASB_INSECURE_COOKIES === '1';
  return process.env.NODE_ENV === 'production' && !insecureForTests ? '; Secure' : '';
}

export function serializeSessionCookie(payload: AsbSession): string {
  const token = serializeSession(payload);
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${sessionCookieSecureFlag()}`;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${sessionCookieSecureFlag()}`;
}

export function parseCookies(header: unknown): Record<string, string> {
  const out: Record<string, string> = {};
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
export function readSessionPayload(token: unknown): AsbSession | null {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmac(body);
  if (!safeEqualStr(sig, expected)) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw as Partial<AsbSession>;
  if (!payload.exp || payload.exp < Date.now()) return null;
  if (!payload.sid) return null;
  return payload as AsbSession;
}
