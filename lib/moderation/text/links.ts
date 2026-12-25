import type { AsbLinksSettings } from '@/types/domain.ts';
import { truncate } from '../../format.ts';
import { t, DEFAULT_LOCALE} from '../../i18n/index.ts';

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi;
const INVITE_RE = /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)[^\s<>"']+/gi;
const EXPLICIT_URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const BARE_DOMAIN_RE =
  /(?<![\p{L}\p{N}@._-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?(?:\/[^\s<>"']*)?/giu;
const FILE_TLDS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'pdf', 'doc', 'docx', 'xls', 'xlsx',
  'ppt', 'pptx', 'zip', 'rar', '7z', 'tar', 'gz', 'mp3', 'wav', 'ogg', 'flac', 'mp4', 'mov', 'avi',
  'mkv', 'webm', 'exe', 'apk', 'dmg', 'txt', 'csv', 'json', 'html', 'css', 'js',
]);

function isInviteUrl(url: string): boolean {
  return /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)/i.test(String(url || ''));
}

function extractHost(url: string): string {
  let s = String(url || '')
    .toLowerCase()
    .trim();
  const hasProtocol = /^[a-z]+:\/\//.test(s);
  s = s.replace(/^[a-z]+:\/\//, '');
  if (!hasProtocol) s = s.replace(/^www\./, '');
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, '');
  return s;
}

function hostAllowed(host: string, allowed: string[]): boolean {
  for (const raw of allowed) {
    const d = String(raw || '').toLowerCase();
    if (!d) continue;
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

/** Проверяет текст на ссылки, инвайты, email и @username. */
export function analyzeLinks(
  text: unknown,
  st: Pick<AsbLinksSettings, 'allowEmails' | 'blockInvites' | 'blockUsernames' | 'allowDomains'>,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
  const raw = String(text || '');
  let work = raw;

  if (st.allowEmails) {
    work = work.replace(EMAIL_RE, ' ');
  } else {
    const emails = raw.match(EMAIL_RE);
    if (emails?.length) {
      return { hit: true, reason: t(locale, 'mod.reason.email', { value: truncate(emails[0], 60) }) };
    }
  }

  if (st.blockInvites) {
    const invites = work.match(INVITE_RE);
    if (invites?.length) {
      return { hit: true, reason: t(locale, 'mod.reason.invite', { value: truncate(invites[0], 60) }) };
    }
  }

  const candidates: string[] = [];
  EXPLICIT_URL_RE.lastIndex = 0;
  BARE_DOMAIN_RE.lastIndex = 0;
  let m: RegExpExecArray | null = EXPLICIT_URL_RE.exec(work);
  while (m) {
    candidates.push(m[0]);
    m = EXPLICIT_URL_RE.exec(work);
  }
  m = BARE_DOMAIN_RE.exec(work);
  while (m) {
    candidates.push(m[0]);
    m = BARE_DOMAIN_RE.exec(work);
  }

  const offenders: string[] = [];
  const seen = new Set<string>();
  for (const cand of candidates) {
    if (isInviteUrl(cand)) continue; // инвайты обработаны выше
    const host = extractHost(cand);
    if (!host) continue;
    const tld = host.split('.').pop() || '';
    if (FILE_TLDS.has(tld)) continue;
    if (hostAllowed(host, st.allowDomains)) continue;
    if (seen.has(host)) continue;
    seen.add(host);
    offenders.push(host);
    if (offenders.length >= 5) break;
  }

  if (offenders.length) {
    return {
      hit: true,
      reason: t(locale, 'mod.reason.link', { value: offenders.slice(0, 3).join(', ') }),
    };
  }

  if (st.blockUsernames) {
    const usernameRe = /(^|[^\p{L}\p{N}_@])@([a-zA-Z][a-zA-Z0-9_]{3,31})\b/gu;
    const usernames: string[] = [];
    let u: RegExpExecArray | null = usernameRe.exec(work);
    while (u) {
      usernames.push(`@${u[2]}`);
      u = usernameRe.exec(work);
    }
    if (usernames.length) {
      return {
        hit: true,
        reason: t(locale, 'mod.reason.username', { value: usernames.slice(0, 3).join(', ') }),
      };
    }
  }

  return { hit: false };
}
