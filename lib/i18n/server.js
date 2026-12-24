import { cookies, headers } from 'next/headers';
import { DEFAULT_LOCALE, normalizeLocale } from './index.js';

/** Локаль для серверных компонентов Next.js: cookie → x-asb-locale → Accept-Language → en. */
export async function getServerLocale() {
  try {
    const store = await cookies();
    const fromCookie = normalizeLocale(store.get('asb_locale')?.value);
    if (fromCookie) return fromCookie;
  } catch {
    /* ignore */
  }
  try {
    const h = await headers();
    const explicit = normalizeLocale(h.get('x-asb-locale'));
    if (explicit) return explicit;
    const cookieHeader = h.get('cookie') || '';
    for (const part of cookieHeader.split(';')) {
      const [name, ...rest] = part.trim().split('=');
      if (name === 'asb_locale') {
        const loc = normalizeLocale(decodeURIComponent(rest.join('=')));
        if (loc) return loc;
      }
    }
    const accept = h.get('accept-language') || '';
    for (const part of accept.split(',')) {
      const loc = normalizeLocale(part.trim().split(';')[0]);
      if (loc) return loc;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_LOCALE;
}
