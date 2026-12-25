import { getConfig } from '../runtime-config.js';
import { checkLols, checkCas } from './clients.js';
import {
  FAIL_CACHE_MS,
  spamDbCacheKey,
  readSpamDbCache,
  writeSpamDbCache,
} from './cache.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Проверяет пользователя по включённым базам с кэшем в Redis.
 * @returns {Promise<{hit:boolean, source?:string, reason?:string, cached?:boolean, error?:string, disabled?:boolean, skipped?:boolean, checked?:boolean}>}
 */
/**
 * @param {any} userId
 * @param {AsbSettings} settings
 * @returns {Promise<{hit:boolean, source?:string, reason?:string, cached?:boolean, error?:string, disabled?:boolean, skipped?:boolean, checked?:boolean}>}
 */
export async function checkSpamDb(userId, settings) {
  const locale = settings?.language || DEFAULT_LOCALE;
  const cfg = settings?.spamDb;
  if (!cfg || !cfg.enabled) return { hit: false, disabled: true };
  if (!cfg.cas && !cfg.lols) return { hit: false };

  let casKey = '';
  if (cfg.cas) {
    try {
      const config = await getConfig();
      casKey = config.casApiKey || '';
    } catch {
      casKey = '';
    }
  }

  // В ключ кэша входят только реально опрашиваемые базы: при включении/выключении
  // LOLS или CAS (или добавлении CAS-ключа) старый кэш не должен переиспользоваться.
  /** @type {string[]} */
  const providers = [];
  if (cfg.lols) providers.push('lols');
  if (cfg.cas && casKey) providers.push('cas');
  if (!providers.length) return { hit: false, skipped: true };

  const cacheKey = spamDbCacheKey(userId, providers);
  const cached = await readSpamDbCache(cacheKey);
  if (cached) return { ...cached, cached: true };

  /** @type {Promise<any>[]} */
  const tasks = [];
  if (cfg.lols) tasks.push(checkLols(userId, locale));
  if (cfg.cas && casKey) tasks.push(checkCas(userId, casKey, locale));

  const settled = await Promise.allSettled(tasks);
  /** @type {any[]} */
  const results = settled.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));

  const ttlMs = Math.max(1, Math.min(60, Number(cfg.cacheMinutes) || 10)) * 60 * 1000;
  const ttlSec = Math.max(60, Math.round(ttlMs / 1000));

  const hitResult = results.find((r) => r.hit);
  if (hitResult) {
    const source = hitResult.source || '';
    const reason =
      source === 'LOLS'
        ? t(locale, 'mod.reason.lols')
        : source === 'CAS'
          ? t(locale, 'mod.reason.cas')
          : hitResult.reason || t(locale, 'mod.reason.spamDbDefault');
    const record = {
      hit: true,
      source,
      reason,
      exp: Date.now() + ttlMs,
    };
    await writeSpamDbCache(cacheKey, record, ttlSec);
    return record;
  }

  const anyChecked = results.some((r) => r.checked);
  const record = {
    hit: false,
    exp: Date.now() + (anyChecked ? ttlMs : FAIL_CACHE_MS),
  };
  await writeSpamDbCache(cacheKey, record, anyChecked ? ttlSec : Math.round(FAIL_CACHE_MS / 1000));
  return anyChecked ? record : { hit: false, error: 'unavailable' };
}
