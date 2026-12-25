import { DEFAULT_LOCALE, t as translate } from '@/lib/i18n/client';

/** @type {any} */
let initPromise = null;

/** Сбрасывает кэш инициализации (используется в тестах). */
export function resetInitOnce() {
  initPromise = null;
}

export function initOnce(/** @type {any} */ t) {
  if (initPromise) return initPromise;
  const tr = typeof t === 'function' ? t : (/** @type {any} */ key) => translate(DEFAULT_LOCALE, key);
  initPromise = (async () => {
    let authError = '';
    let preferredChat = null;
    try {
      if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
        try {
          window.Telegram.WebApp.ready();
          window.Telegram.WebApp.expand?.();
        } catch {
          /* ignore */
        }
      }
      const params = new URLSearchParams(window.location.search);
      preferredChat = params.get('chat');
      const initData = window.Telegram?.WebApp?.initData || '';

      if (initData) {
        try {
          const res = await fetch('/api/auth/telegram', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            authError = data.error || tr('toast.telegramLoginFailed');
          }
        } catch {
          authError = tr('toast.telegramLoginNetwork');
        }
      }
    } catch {
      authError = tr('toast.initFailed');
    }
    return { authError, preferredChat };
  })();
  return initPromise;
}
