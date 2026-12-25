import crypto from 'node:crypto';
import { getStorageConfig } from './env.ts';

// ---------- key derivation / encryption ----------

const derivedKeyCache = new Map<string, Buffer>();

/**
 * Материал ключа: CONFIG_ENCRYPTION_KEY → SESSION_SECRET → токен Redis REST.
 * Токен Redis уже обязателен в переменных окружения, поэтому дамп Redis без env
 * не позволит расшифровать секреты. При смене ключевого материала секреты
 * нужно ввести заново (панель сообщит об этом).
 */
function keyMaterial(): string {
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

function deriveKey(purpose: string): Buffer {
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

export function getSessionSigningKey(): Buffer {
  return deriveKey('session');
}

export function getEncryptionKey(): Buffer {
  return deriveKey('config');
}

const SECRETS_AAD = Buffer.from('asb:secrets:v1', 'utf8');

export interface EncryptedSecretsBlob {
  v: number;
  iv: string;
  tag: string;
  data: string;
  [key: string]: unknown;
}

export function encryptSecrets(obj: unknown): EncryptedSecretsBlob {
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

export function decryptSecrets(blob: unknown): Record<string, unknown> | null {
  try {
    const src = blob && typeof blob === 'object' ? (blob as Partial<EncryptedSecretsBlob>) : null;
    if (!src) return null;
    const { v, iv, tag, data } = src;
    if (v !== 1 || !iv || !tag || !data) return null;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAAD(SECRETS_AAD);
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    const out = Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]);
    const parsed: unknown = JSON.parse(out.toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function safeEqualStr(a: unknown, b: unknown): boolean {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest();
  const equal = crypto.timingSafeEqual(ha, hb);
  return equal && String(a ?? '').length === String(b ?? '').length;
}
