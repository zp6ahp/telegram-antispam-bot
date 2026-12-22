import { truncate } from '../format.js';

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;
const HOMOGLYPHS = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  i: 'и',
};

/** Приводит текст к виду, устойчивому к обходам фильтра (регистр, латиница-двойники, zero-width). */
export function normalizeText(text) {
  let s = String(text || '')
    .normalize('NFKC')
    .toLowerCase();
  s = s.replace(ZERO_WIDTH_RE, '');
  s = s.replace(/[a-z]/g, (ch) => HOMOGLYPHS[ch] || ch);
  s = s
    .replace(/ё/g, 'е')
    .replace(/[ії]/g, 'и')
    .replace(/є/g, 'е')
    .replace(/ґ/g, 'г');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

function isInviteUrl(url) {
  return /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)/i.test(String(url || ''));
}

function extractHost(url) {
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

function hostAllowed(host, allowed) {
  for (const raw of allowed || []) {
    const d = String(raw || '').toLowerCase();
    if (!d) continue;
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

/**
 * Проверяет текст на ссылки, инвайты, email и @username.
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeLinks(text, st) {
  const raw = String(text || '');
  let work = raw;

  if (st.allowEmails) {
    work = work.replace(EMAIL_RE, ' ');
  } else {
    const emails = raw.match(EMAIL_RE);
    if (emails && emails.length) {
      return { hit: true, reason: `E-mail адрес: ${truncate(emails[0], 60)}` };
    }
  }

  if (st.blockInvites) {
    const invites = work.match(INVITE_RE);
    if (invites && invites.length) {
      return { hit: true, reason: `Приглашение в другой чат: ${truncate(invites[0], 60)}` };
    }
  }

  const candidates = [];
  EXPLICIT_URL_RE.lastIndex = 0;
  BARE_DOMAIN_RE.lastIndex = 0;
  let m;
  while ((m = EXPLICIT_URL_RE.exec(work))) candidates.push(m[0]);
  while ((m = BARE_DOMAIN_RE.exec(work))) candidates.push(m[0]);

  const offenders = [];
  const seen = new Set();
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
    return { hit: true, reason: `Запрещённая ссылка: ${offenders.slice(0, 3).join(', ')}` };
  }

  if (st.blockUsernames) {
    const usernameRe = /(^|[^\p{L}\p{N}_@])@([a-zA-Z][a-zA-Z0-9_]{3,31})\b/gu;
    const usernames = [];
    let u;
    while ((u = usernameRe.exec(work))) usernames.push(`@${u[2]}`);
    if (usernames.length) {
      return { hit: true, reason: `Упоминание username: ${usernames.slice(0, 3).join(', ')}` };
    }
  }

  return { hit: false };
}

/**
 * Проверяет текст на стоп-слова (обычные или regex).
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeStopWords(text, st) {
  const words = st.words || [];
  if (!words.length) return { hit: false };

  if (st.useRegex) {
    const raw = String(text || '');
    for (const pattern of words) {
      try {
        const re = new RegExp(pattern, 'iu');
        if (re.test(raw)) {
          return { hit: true, reason: `Стоп-слово (regex): ${truncate(pattern, 60)}` };
        }
      } catch {
        /* некорректное выражение пропускаем */
      }
    }
    return { hit: false };
  }

  const norm = normalizeText(text);
  if (!norm) return { hit: false };
  const compact = norm.replace(/[^\p{L}\p{N}]+/gu, '');

  for (const word of words) {
    const nw = normalizeText(word);
    if (!nw) continue;
    if (st.matchSubstring) {
      if (norm.includes(nw)) {
        return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
      }
      const nwc = nw.replace(/[^\p{L}\p{N}]+/gu, '');
      if (nwc.length >= 5 && compact.includes(nwc)) {
        return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
      }
    } else {
      try {
        const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(nw)}(?=$|[^\\p{L}\\p{N}])`, 'u');
        if (re.test(norm)) {
          return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { hit: false };
}

export function analyzeCaps(text, st) {
  const letters = Array.from(String(text || '')).filter((c) => /\p{L}/u.test(c));
  if (letters.length < st.minLength) return { hit: false };
  const upper = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  const percent = Math.round((upper / letters.length) * 100);
  if (percent >= st.percent) {
    return { hit: true, reason: `Слишком много заглавных букв (${percent}%)` };
  }
  return { hit: false };
}

export function analyzeEmoji(text, st) {
  const matches = String(text || '').match(/\p{Extended_Pictographic}/gu) || [];
  if (matches.length > st.maxCount) {
    return { hit: true, reason: `Слишком много эмодзи (${matches.length})` };
  }
  return { hit: false };
}

export function isChannelForward(msg) {
  if (!msg || msg.is_automatic_forward) return false;
  if (msg.forward_origin?.type === 'channel') return true;
  if (msg.forward_from_chat?.type === 'channel') return true;
  return false;
}

export function hashText(text) {
  const s = normalizeText(text);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
