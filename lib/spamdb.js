import { getJSON, setJSON } from './store.js';
import { getConfig } from './runtime-config.js';

/**
 * Проверка пользователя по внешним базам спамеров:
 *  - CAS (Combot Anti-Spam): https://api.cas.chat/check?user_id=…&api_key=…
 *    требует бесплатный API-ключ Combot (панель → «Бот и доступ» → CAS API key, или env CAS_API_KEY);
 *  - LOLS (@LolsBot): https://api.lols.bot/account?id=…&quick=1 — бесплатно, без ключа.
 *
 * Запросы идут параллельно с коротким таймаутом и не роняют бота: при любой ошибке
 * считается, что база ничего не нашла (fail-open), а результат кэшируется в Redis.
 */

const REQUEST_TIMEOUT_MS = 1800;
const FAIL_CACHE_MS = 60 * 1000;

async function fetchJson(url, { redirect = 'follow' } = {}) {
  const res = await fetch(url, {
    method: 'GET',
    redirect,
    cache: 'no-store',
    headers: { Accept: 'application/json', 'User-Agent': 'AntiSpamBot/1.0' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** @returns {Promise<{hit:boolean, checked?:boolean, source?:string, reason?:string, error?:string}>} */
export async function checkLols(userId) {
  try {
    const data = await fetchJson(
      `https://api.lols.bot/account?id=${encodeURIComponent(userId)}&quick=1`
    );
    if (!data || data.ok === false) {
      return { hit: false, error: data?.error || 'api_error' };
    }
    const hit = data.banned === true || data.scammer === true || data.scamrsalert === true;
    return {
      hit,
      checked: true,
      source: 'LOLS',
      reason: hit ? 'Пользователь в базе спамеров LOLS (@LolsBot)' : '',
    };
  } catch {
    return { hit: false, error: 'network' };
  }
}

/** @returns {Promise<{hit:boolean, checked?:boolean, source?:string, reason?:string, error?:string}>} */
export async function checkCas(userId, apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) return { hit: false, skipped: true };
  try {
    const url = `https://api.cas.chat/check?user_id=${encodeURIComponent(userId)}&api_key=${encodeURIComponent(key)}`;
    // При неверном ключе CAS отвечает редиректом на combot.org — не идём по нему.
    const data = await fetchJson(url, { redirect: 'manual' });
    if (!data || data.ok !== true) {
      return { hit: false, error: data?.description || data?.error || 'api_error' };
    }
    const r = data.result;
    const hit =
      r === true ||
      (r && typeof r === 'object' && (r.offender === true || r.banned === true || r.spam === true)) ||
      data.banned === true ||
      data.offender === true;
    return {
      hit,
      checked: true,
      source: 'CAS',
      reason: hit ? 'Пользователь в базе спамеров CAS (Combot Anti-Spam)' : '',
    };
  } catch {
    return { hit: false, error: 'network' };
  }
}

/**
 * Проверяет пользователя по включённым базам с кэшем в Redis.
 * @returns {Promise<{hit:boolean, source?:string, reason?:string, cached?:boolean, error?:string, disabled?:boolean}>}
 */
export async function checkSpamDb(userId, settings) {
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
  const providers = [];
  if (cfg.lols) providers.push('lols');
  if (cfg.cas && casKey) providers.push('cas');
  if (!providers.length) return { hit: false, skipped: true };

  const cacheKey = `spamdb:${userId}:${providers.join('+')}`;
  try {
    const cached = await getJSON(cacheKey, null);
    if (cached && cached.exp > Date.now()) {
      return { ...cached, cached: true };
    }
  } catch {
    /* кэш недоступен — просто идём в API */
  }

  const tasks = [];
  if (cfg.lols) tasks.push(checkLols(userId));
  if (cfg.cas && casKey) tasks.push(checkCas(userId, casKey));

  const settled = await Promise.allSettled(tasks);
  const results = settled
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value);

  const ttlMs = Math.max(1, Math.min(60, Number(cfg.cacheMinutes) || 10)) * 60 * 1000;
  const ttlSec = Math.max(60, Math.round(ttlMs / 1000));

  const hitResult = results.find((r) => r.hit);
  if (hitResult) {
    const record = {
      hit: true,
      source: hitResult.source || '',
      reason: hitResult.reason || 'Пользователь найден в базе спамеров',
      exp: Date.now() + ttlMs,
    };
    try {
      await setJSON(cacheKey, record, ttlSec);
    } catch {
      /* ignore */
    }
    return record;
  }

  const anyChecked = results.some((r) => r.checked);
  const record = {
    hit: false,
    exp: Date.now() + (anyChecked ? ttlMs : FAIL_CACHE_MS),
  };
  try {
    await setJSON(cacheKey, record, anyChecked ? ttlSec : Math.round(FAIL_CACHE_MS / 1000));
  } catch {
    /* ignore */
  }
  return anyChecked ? record : { hit: false, error: 'unavailable' };
}
