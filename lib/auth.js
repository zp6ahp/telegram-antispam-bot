import crypto from 'node:crypto';
import { getSessionSigningKey, safeEqualStr, verifyPasswordHash } from './config.js';
import { getConfig, isGlobalAdminInConfig } from './runtime-config.js';
import { getChatIds, getChatInfo } from './chatdata.js';
import { isChatAdmin } from './telegram.js';
import { fullName } from './format.js';

const COOKIE_NAME = 'asb_session';
const SESSION_TTL_SEC = 7 * 24 * 3600;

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
export async function getSession(req) {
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
    exp: payload.exp,
    global,
  };
}

// ---------- Telegram WebApp initData ----------

/**
 * Проверяет подпись initData из Telegram WebApp (Mini App).
 * Документация: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * @returns {Promise<object|null>} объект пользователя Telegram или null
 */
export async function validateInitData(initData) {
  const { botToken } = await getConfig();
  if (!botToken || !initData || typeof initData !== 'string') return null;
  let params;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const pairs = [];
  for (const [key, value] of params.entries()) pairs.push([key, value]);
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!safeEqualStr(hash.toLowerCase(), computed)) return null;

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 24 * 3600) return null;

  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !user.id) return null;
    return user;
  } catch {
    return null;
  }
}

export function sessionFromTelegramUser(user, config) {
  return makeSession({
    uid: user.id,
    name: fullName(user),
    via: 'telegram',
    authVersion: config.authVersion,
  });
}

// ---------- access helpers ----------

export async function getAccessibleChats(session) {
  if (!session) return [];
  const ids = await getChatIds();
  const infos = (await Promise.all(ids.map((id) => getChatInfo(id)))).filter(Boolean);
  const out = [];
  for (const info of infos) {
    if (session.global) {
      out.push(info);
      continue;
    }
    if (!info.active) continue;
    try {
      if (await isChatAdmin(String(info.id), session.uid)) out.push(info);
    } catch {
      /* пропускаем чат при ошибке проверки */
    }
  }
  out.sort((a, b) => {
    const aa = a.active !== false ? 0 : 1;
    const bb = b.active !== false ? 0 : 1;
    if (aa !== bb) return aa - bb;
    return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
  });
  return out;
}

export async function canManageChat(session, chatId) {
  if (!session) return false;
  if (session.global) return true;
  const info = await getChatInfo(chatId);
  if (!info || !info.active) return false;
  try {
    return await isChatAdmin(chatId, session.uid);
  } catch {
    return false;
  }
}

// ---------- passwords / shared secrets ----------

/**
 * Проверяет пароль администратора. Если пароль задан в панели (scrypt-хэш) —
 * используется только он; иначе — ADMIN_PASSWORD из переменных окружения.
 */
export async function checkPassword(provided) {
  const config = await getConfig();
  const pw = String(provided ?? '');
  if (config.adminPasswordSet) {
    return verifyPasswordHash(pw, config.adminPasswordHash);
  }
  if (config.envAdminPasswordSet) {
    return safeEqualStr(pw, config.envAdminPassword);
  }
  return false;
}

export function getRequestSecret(req) {
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (bearer) return bearer;
  const header = req.headers.get('x-cron-secret') || req.headers.get('x-setup-secret');
  if (header) return header;
  try {
    const url = new URL(req.url);
    return url.searchParams.get('secret') || '';
  } catch {
    return '';
  }
}

export async function checkSharedSecret(provided) {
  const config = await getConfig();
  if (!config.setupSecret || !provided) return false;
  return safeEqualStr(provided, config.setupSecret);
}

export function publicUser(session) {
  if (!session) return null;
  return {
    id: session.uid,
    name: session.name,
    global: Boolean(session.global),
    via: session.via,
  };
}
