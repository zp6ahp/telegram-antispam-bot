import crypto from 'node:crypto';
import { getStorageConfig } from './env.js';

// ---------- key derivation / encryption ----------

const derivedKeyCache = new Map();

/**
 * Материал ключа: CONFIG_ENCRYPTION_KEY → SESSION_SECRET → токен Redis REST.
 * Токен Redis уже обязателен в переменных окружения, поэтому дамп Redis без env
 * не позволит расшифровать секреты. При смене ключевого материала секреты
 * нужно ввести заново (панель сообщит об этом).
 */
function keyMaterial() {
  const explicit = (process.env.CONFIG_ENCRYPTION_KEY || process.env.SESSION_SECRET || '').trim();
  if (explicit) return `explicit:${explicit}`;
  const { redisToken, configured } = getStorageConfig();
  if (configured && redisToken) return `redis:${redisToken}`;
  const g = globalThis;
  if (!g.__asbEphemeralKeyMaterial) {
    g.__asbEphemeralKeyMaterial = crypto.randomBytes(32).toString('hex');
  }
  return `ephemeral:${g.__asbEphemeralKeyMaterial}`;
}

function deriveKey(purpose) {
  const material = keyMaterial();
  const cacheKey = `${purpose}:${crypto.createHash('sha256').update(material).digest('hex')}`;
  let key = derivedKeyCache.get(cacheKey);
  if (!key) {
    key = Buffer.from(
      crypto.hkdfSync('sha256', Buffer.from(material, 'utf8'), `asb:${purpose}:v1`, 'asb-key-material', 32)
    );
    derivedKeyCache.set(cacheKey, key);
  }
  return key;
}

export function getSessionSigningKey() {
  return deriveKey('session');
}

export function getEncryptionKey() {
  return deriveKey('config');
}

const SECRETS_AAD = Buffer.from('asb:secrets:v1', 'utf8');

export function encryptSecrets(obj) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(SECRETS_AAD);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj || {}), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    data: data.toString('base64url'),
  };
}

export function decryptSecrets(blob) {
  try {
    if (!blob || blob.v !== 1 || !blob.iv || !blob.tag || !blob.data) return null;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(blob.iv, 'base64url'));
    decipher.setAAD(SECRETS_AAD);
    decipher.setAuthTag(Buffer.from(blob.tag, 'base64url'));
    const out = Buffer.concat([
      decipher.update(Buffer.from(blob.data, 'base64url')),
      decipher.final(),
    ]);
    const parsed = JSON.parse(out.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// ---------- password hashing (scrypt) ----------

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPasswordHash(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;
    // Защита от намеренно огромных параметров
    if (N < 1024 || N > 1 << 20 || r < 1 || r > 32 || p < 1 || p > 16) return false;
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (!salt.length || !expected.length) return false;
    const actual = crypto.scryptSync(String(password), salt, expected.length, {
      N,
      r,
      p,
      maxmem: 256 * 1024 * 1024,
    });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function safeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest();
  const equal = crypto.timingSafeEqual(ha, hb);
  return equal && String(a ?? '').length === String(b ?? '').length;
}
