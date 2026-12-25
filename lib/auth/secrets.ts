import type { AsbPublicUser, AsbSession } from '@/types/domain.ts';
import { safeEqualStr, verifyPasswordHash } from '../config.ts';
import { getConfig } from '../runtime-config.ts';

/**
 * Проверяет пароль администратора. Если пароль задан в панели (scrypt-хэш) —
 * используется только он; иначе — ADMIN_PASSWORD из переменных окружения.
 */
export async function checkPassword(provided: unknown): Promise<boolean> {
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

export function getRequestSecret(req: Request): string {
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

export async function checkSharedSecret(provided: unknown): Promise<boolean> {
  const config = await getConfig();
  if (!config.setupSecret || !provided) return false;
  return safeEqualStr(provided, config.setupSecret);
}

export function publicUser(session: AsbSession | null | undefined): AsbPublicUser | null {
  if (!session) return null;
  return {
    id: session.uid,
    name: session.name,
    global: Boolean(session.global),
    via: session.via,
  };
}
