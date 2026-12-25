import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

const REQUEST_TIMEOUT_MS = 1800;


/** @param {any} url @param {{ redirect?: RequestRedirect }} [options] @returns {Promise<any>} */
async function fetchJson(url: any, { redirect = 'follow' as RequestRedirect }: { redirect?: RequestRedirect } = {}): Promise<any> {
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

/** @returns {Promise<{hit:boolean, checked?:boolean, source?:string, reason?:string, error?:string, skipped?:boolean}>} */
/** @param {any} userId @param {string} [locale] @returns {Promise<{hit:boolean, checked?:boolean, source?:string, reason?:string, error?:string, skipped?:boolean}>} */
export async function checkLols(userId: any, locale: string = DEFAULT_LOCALE): Promise<{ hit: boolean; checked?: boolean; source?: string; reason?: string; error?: string; skipped?: boolean }> {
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
      reason: hit ? t(locale, 'mod.reason.lols') : '',
    };
  } catch {
    return { hit: false, error: 'network' };
  }
}

/** @param {any} userId @param {unknown} apiKey @param {string} [locale] @returns {Promise<{hit:boolean, checked?:boolean, source?:string, reason?:string, error?:string, skipped?:boolean}>} */
export async function checkCas(
  userId: any,
  apiKey: unknown,
  locale: string = DEFAULT_LOCALE
): Promise<{ hit: boolean; checked?: boolean; source?: string; reason?: string; error?: string; skipped?: boolean }> {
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
      reason: hit ? t(locale, 'mod.reason.cas') : '',
    };
  } catch {
    return { hit: false, error: 'network' };
  }
}
