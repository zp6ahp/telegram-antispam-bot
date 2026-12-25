'use client';
import type { AsbPhase } from '@/types/ui.ts';

import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { initOnce } from './initOnce';
import { useI18n } from '../i18n/I18nProvider';

/**
 * Первичная инициализация панели: вход по initData Telegram WebApp и загрузка
 * текущей сессии. Вынесено из useAdminAuth, чтобы хук отвечал только за сессию.
 */
interface UseAdminInitInput {
  loadMe: (preferred?: string | null) => Promise<void>;
  setNotices: Dispatch<SetStateAction<string[]>>;
  setPhase: Dispatch<SetStateAction<AsbPhase>>;
}

export default function useAdminInit({ loadMe, setNotices, setPhase }: UseAdminInitInput) {
  const { t } = useI18n();
  // biome-ignore lint/correctness/useExhaustiveDependencies: init runs once on mount; loadMe/setNotices/setPhase are stable parent callbacks
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { authError, preferredChat } = await initOnce(t);
        if (!active) return;
        if (authError) {
          setNotices((prev) => (prev.includes(authError) ? prev : [...prev, authError]));
        }
        await loadMe(preferredChat);
      } catch {
        if (active) {
          setPhase('login');
          setNotices((prev) => [...prev, t('toast.initFailed')]);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);
}
