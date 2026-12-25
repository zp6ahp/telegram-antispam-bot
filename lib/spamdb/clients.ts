import { t, DEFAULT_LOCALE} from '../i18n/index.ts';
import type { SpamDbResult } from './check.ts';

interface LolsResponse {
  ok?: boolean;
  error?: unknown;
  banned?: boolean;
  scammer?: boolean;
  scamrsalert?: boolean;
}

interface CasResponse {
  ok?: boolean;
  description?: unknown;
  error?: unknown;
  result?: unknown;
  banned?: boolean;
  offender?: boolean;
  spam?: boolean;
}

function asRecord<T>(value: unknown): T | null {
  return value && typeof value === 'object' ? (value as T) : null;
}

const REQUEST_TIMEOUT_MS = 1800;


async function fetchJson(url: string, { redirect = 'follow' as RequestRedirect }: { redirect?: RequestRedirect } = {}): Promise<unknown> {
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

export async function checkLols(userId: number, locale: string = DEFAULT_LOCALE): Promise<SpamDbResult> {
  try {
    const data = asRecord<LolsResponse>(
      await fetchJson(`https://api.lols.bot/account?id=${encodeURIComponent(userId)}&quick=1`)
    );
    if (!data || data.ok === false) {
      return { hit: false, error: data?.error ? String(data.error) : 'api_error' };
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

export async function checkCas(
  userId: number,
  apiKey: unknown,
  locale: string = DEFAULT_LOCALE
): Promise<SpamDbResult> {
  const key = String(apiKey || '').trim();
  if (!key) return { hit: false, skipped: true };
  try {
    const url = `https://api.cas.chat/check?user_id=${encodeURIComponent(userId)}&api_key=${encodeURIComponent(key)}`;
    // При неверном ключе CAS отвечает редиректом на combot.org — не идём по нему.
    const data = asRecord<CasResponse>(await fetchJson(url, { redirect: 'manual' }));
    if (!data || data.ok !== true) {
      return { hit: false, error: data?.description ? String(data.description) : data?.error ? String(data.error) : 'api_error' };
    }
    const r = data.result as CasResponse | boolean | null | undefined;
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
