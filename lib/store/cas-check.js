import { getStorageConfig } from '../config.js';
import { redisCommand } from './redis.js';
import { kvCompareAndDel, kvCompareAndExpire } from './cas.js';

const EVAL_PROBE = 'return 1';
const HINT =
  'Включите ALLOW_REDIS_CAS_FALLBACK=1 (неатомарный fallback, только как временная мера) ' +
  'или используйте Redis с поддержкой Lua EVAL.';

/**
 * Проверяет поддержку Lua EVAL и атомарных CAS-операций в настроенном Redis.
 * Не использует fallback: при отсутствии EVAL возвращает supported:false.
 * @returns {Promise<{ok:boolean, configured:boolean, supported:boolean, error?:string, hint?:string}>}
 */
export async function checkRedisCasSupport() {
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
  } catch (/** @type {any} */ error) {
    return {
      ok: false,
      configured: true,
      supported: false,
      error: String(error?.message || error),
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
  } catch (/** @type {any} */ error) {
    try {
      await redisCommand(['DEL', key]);
    } catch {
      /* ignore cleanup failure */
    }
    return {
      ok: false,
      configured: true,
      supported: true,
      error: String(error?.message || error),
      hint: HINT,
    };
  }
}
