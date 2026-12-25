import type { AsbSession } from '@/types/domain.ts';
import { kvGet, kvSet } from '../store.ts';
import { SESSION_TTL_SEC } from './session-token.ts';
import { logger } from '../logger.ts';

// Активные сессии кэшируем на секунду, чтобы отзыв из другого инстанса
// применялся с задержкой не более секунды, а не на каждый запрос шёл Redis GET.
const DEFAULT_REVOKE_NEGATIVE_CACHE_TTL_MS = 1000;

function negativeCacheTtlMs(): number {
  const n = Number(process.env.SESSION_REVOKE_CACHE_TTL_MS);
  if (!Number.isFinite(n)) return DEFAULT_REVOKE_NEGATIVE_CACHE_TTL_MS;
  return Math.min(60000, Math.max(0, n));
}

function revokeFailClosed(): boolean {
  const flag = process.env.SESSION_REVOKE_FAIL_CLOSED;
  if (flag === '1') return true;
  if (flag === '0') return false;
  // В production по умолчанию fail-closed: при недоступности Redis сессия считается недействительной.
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

let warnedFailClosed = false;
const revokedCache = new Map<string, { revoked: boolean; expiresAt: number }>();
const MAX_REVOKED_CACHE = 5000;

function setRevokedCache(sid: string, entry: { revoked: boolean; expiresAt: number }): void {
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

/** Проверяет sid в denylist Redis с негативным кэшем (fresh=true обходит кэш). */
export async function isSessionRevoked(
  sid: string,
  { fresh = false, exp }: { fresh?: boolean; exp?: number | string } = {}
): Promise<boolean> {
  const cached = fresh ? null : revokedCache.get(sid);
  if (cached && cached.expiresAt > Date.now()) return cached.revoked;

  let revoked = false;
  try {
    revoked = Boolean(await kvGet(`session:revoked:${sid}`));
  } catch (error) {
    if (revokeFailClosed()) {
      if (!warnedFailClosed) {
        warnedFailClosed = true;
        const e = error as { message?: string };
        logger.warn('[session] Redis unavailable — denying sessions (fail-closed):', e?.message || error);
      }
      return true;
    }
    revoked = false; // явно разрешён fail-open режим (SESSION_REVOKE_FAIL_CLOSED=0 / не production)
  }
  if (revoked) {
    const expiresAt = Number(exp) || Date.now() + SESSION_TTL_SEC * 1000;
    setRevokedCache(sid, { revoked: true, expiresAt });
  } else if (!fresh && negativeCacheTtlMs() > 0) {
    setRevokedCache(sid, { revoked: false, expiresAt: Date.now() + negativeCacheTtlMs() });
  }
  return revoked;
}

/** Отзывает конкретную сессию (logout) до истечения её срока. */
export async function revokeSession(session: AsbSession | null | undefined): Promise<boolean> {
  if (!session?.sid) return false;
  const exp = Number(session.exp);
  if (!Number.isFinite(exp)) return false;
  const ttl = Math.max(60, Math.ceil((exp - Date.now()) / 1000));
  if (!Number.isFinite(ttl)) return false;
  await kvSet(`session:revoked:${session.sid}`, '1', ttl);
  setRevokedCache(session.sid, { revoked: true, expiresAt: exp });
  return true;
}
