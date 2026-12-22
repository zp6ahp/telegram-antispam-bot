'use client';

import { useEffect } from 'react';
import { initOnce } from './initOnce';

/**
 * Первичная инициализация панели: вход по initData Telegram WebApp и загрузка
 * текущей сессии. Вынесено из useAdminAuth, чтобы хук отвечал только за сессию.
 */
export default function useAdminInit({ loadMe, setNotices, setPhase }) {
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { authError, preferredChat } = await initOnce();
        if (!active) return;
        if (authError) {
          setNotices((prev) => (prev.includes(authError) ? prev : [...prev, authError]));
        }
        await loadMe(preferredChat);
      } catch {
        if (active) {
          setPhase('login');
          setNotices((prev) => [...prev, 'Не удалось инициализировать панель.']);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
