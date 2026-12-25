'use client';

import { useEffect } from 'react';
import { initOnce } from './initOnce';
import { useI18n } from '../i18n/I18nProvider';

/**
 * Первичная инициализация панели: вход по initData Telegram WebApp и загрузка
 * текущей сессии. Вынесено из useAdminAuth, чтобы хук отвечал только за сессию.
 */
export default function useAdminInit(/** @type {any} */ { loadMe, setNotices, setPhase }) {
  const { t } = useI18n();
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { authError, preferredChat } = await initOnce(t);
        if (!active) return;
        if (authError) {
          setNotices((/** @type {any} */ prev) => (prev.includes(authError) ? prev : [...prev, authError]));
        }
        await loadMe(preferredChat);
      } catch {
        if (active) {
          setPhase('login');
          setNotices((/** @type {any} */ prev) => [...prev, t('toast.initFailed')]);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
