// @ts-check
import { safeEqualStr, verifyPasswordHash } from '../config.js';
import { getConfig } from '../runtime-config.js';

// ---------- passwords / shared secrets ----------

/**
 * Проверяет пароль администратора. Если пароль задан в панели (scrypt-хэш) —
 * используется только он; иначе — ADMIN_PASSWORD из переменных окружения.
 * @param {unknown} provided
 * @returns {Promise<boolean>}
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

/** @param {Request} req @returns {string} */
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

/** @param {unknown} provided @returns {Promise<boolean>} */
export async function checkSharedSecret(provided) {
  const config = await getConfig();
  if (!config.setupSecret || !provided) return false;
  return safeEqualStr(provided, config.setupSecret);
}

/** @param {AsbSession | null | undefined} session @returns {AsbPublicUser | null} */
export function publicUser(session) {
  if (!session) return null;
  return {
    id: session.uid,
    name: session.name,
    global: Boolean(session.global),
    via: session.via,
  };
}
