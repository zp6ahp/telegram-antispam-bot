import crypto from 'node:crypto';

/**
 * Чистые помощники конфигурации: переменные окружения хранилища, криптография,
 * валидация значений. Динамическая конфигурация (токен бота и т.д.) живёт
 * в lib/runtime-config.js и хранится в Redis в зашифрованном виде.
 */

// ---------- storage env (только переменные окружения — нужны до чтения Redis) ----------

export function getStorageConfig() {
  const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const redisToken = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  return { redisUrl, redisToken, configured: Boolean(redisUrl && redisToken) };
}

export function storageConfigured() {
  return getStorageConfig().configured;
}

// ---------- env fallbacks ----------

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
export function parseAdminIdsInput(value) {
  let items;
  if (Array.isArray(value)) {
    items = value.map((v) => String(v ?? '').trim()).filter(Boolean);
  } else if (value === null || value === undefined || typeof value === 'string') {
    items = String(value ?? '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    return { ok: false, error: 'Некорректный список ID администраторов.' };
  }
  if (items.length > 100) return { ok: false, error: 'Слишком много ID — максимум 100.' };
  for (const item of items) {
    if (!/^\d{1,16}$/.test(item)) {
      return {
        ok: false,
        error: `Некорректный ID «${item.slice(0, 24)}». Нужны числовые Telegram ID, по одному в строке или через запятую.`,
      };
    }
    const n = Number(item);
    if (!Number.isSafeInteger(n) || n <= 0) {
      return { ok: false, error: `Некорректный ID «${item.slice(0, 24)}».` };
    }
  }
  return { ok: true, ids: parseAdminIdList(items) };
}

export function trimSlash(url) {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '');
}

export function detectedAppUrl() {
  const explicit = trimSlash(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL);
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return '';
}

export function getEnvSetupSecret() {
  return (process.env.SETUP_SECRET || process.env.CRON_SECRET || '').trim();
}

/**
 * Код первого входа в мастер настройки /admin (пока панель не настроена).
 * По умолчанию — 2468; переопределяется переменной FIRST_RUN_PASSWORD
 * (или FIRST_RUN_PIN), а для совместимости — SETUP_SECRET / CRON_SECRET.
 */
export const DEFAULT_FIRST_RUN_PASSWORD = '2468';

export function getFirstRunPassword() {
  return (
    (
      process.env.FIRST_RUN_PASSWORD ||
      process.env.FIRST_RUN_PIN ||
      process.env.SETUP_SECRET ||
      process.env.CRON_SECRET ||
      ''
    ).trim() || DEFAULT_FIRST_RUN_PASSWORD
  );
}

export function getEnvFallback() {
  return {
    botToken: (process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    webhookSecret: (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    setupSecret: getEnvSetupSecret(),
    adminIds: parseAdminIdList(process.env.ADMIN_IDS || process.env.ADMIN_ID || ''),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    casApiKey: (process.env.CAS_API_KEY || '').trim(),
    appUrl: detectedAppUrl(),
  };
}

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

export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200;
}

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
