import { getStorageConfig } from '../config.ts';
import { redisCommand } from './redis.ts';
import { kvCompareAndDel, kvCompareAndExpire } from './cas.ts';

const EVAL_PROBE = 'return 1';
const HINT =
  'Включите ALLOW_REDIS_CAS_FALLBACK=1 (неатомарный fallback, только как временная мера) ' +
  'или используйте Redis с поддержкой Lua EVAL.';

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (message) return String(message);
  }
  return String(error);
}

/**
 * Проверяет поддержку Lua EVAL и атомарных CAS-операций в настроенном Redis.
 * Не использует fallback: при отсутствии EVAL возвращает supported:false.
 */
export async function checkRedisCasSupport(): Promise<{
  ok: boolean;
  configured: boolean;
  supported: boolean;
  error?: string;
  hint?: string;
}> {
  const cfg = getStorageConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      supported: false,
      error: 'Redis не настроен (UPSTASH_REDIS_REST_URL / KV_REST_API_URL).',
    };
  }

  try {
    const probe = Number(await redisCommand(['EVAL', EVAL_PROBE, '0']));
    if (probe !== 1) {
      return {
        ok: false,
        configured: true,
        supported: false,
        error: `Неожиданный ответ EVAL: ${JSON.stringify(probe)}`,
        hint: HINT,
      };
    }
  } catch (error) {
    return {
      ok: false,
      configured: true,
      supported: false,
      error: errorText(error),
      hint: HINT,
    };
  }

  const suffix = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const key = `asb:cas-check:${suffix}`;
  const token = `token:${suffix}`;
  try {
    await redisCommand(['SET', key, token, 'EX', '30']);
    const delOk = await kvCompareAndDel(key, token);
    if (delOk !== 1) {
      try {
        await redisCommand(['DEL', key]);
      } catch {
        /* ignore cleanup failure */
      }
      return {
        ok: false,
        configured: true,
        supported: true,
        error: 'EVAL поддерживается, но compare-and-del вернул не 1.',
        hint: HINT,
      };
    }
    await redisCommand(['SET', key, token, 'EX', '30']);
    const expOk = await kvCompareAndExpire(key, token, 30);
    await redisCommand(['DEL', key]);
    if (expOk !== 1) {
      return {
        ok: false,
        configured: true,
        supported: true,
        error: 'EVAL поддерживается, но compare-and-expire вернул не 1.',
        hint: HINT,
      };
    }
    return { ok: true, configured: true, supported: true };
  } catch (error) {
    try {
      await redisCommand(['DEL', key]);
    } catch {
      /* ignore cleanup failure */
    }
    return {
      ok: false,
      configured: true,
      supported: true,
      error: errorText(error),
      hint: HINT,
    };
  }
}
