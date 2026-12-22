let initPromise = null;

/** Сбрасывает кэш инициализации (используется в тестах). */
export function resetInitOnce() {
  initPromise = null;
}

export function initOnce() {
  if (initPromise) return initPromise;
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
            authError = data.error || 'Не удалось войти через Telegram.';
          }
        } catch {
          authError = 'Ошибка сети при входе через Telegram.';
        }
      }
    } catch {
      authError = 'Не удалось инициализировать панель.';
    }
    return { authError, preferredChat };
  })();
  return initPromise;
}
