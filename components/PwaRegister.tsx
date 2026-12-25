'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './i18n/I18nProvider';

/**
 * Регистрирует service worker (в production) и показывает кнопку установки
 * приложения, когда браузер предлагает установку PWA (Chrome/Edge/Android).
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export default function PwaRegister() {
  const { t } = useI18n();
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* ignore */
      });
    }

    const checkStandalone = () => {
      try {
        if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
      } catch {
        /* ignore */
      }
    };
    checkStandalone();

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || !promptEvent) return null;

  const install = async () => {
    try {
      promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      /* ignore */
    }
    setPromptEvent(null);
  };

  return (
    <div className="pwa-install">
      <button type="button" className="btn btn-primary btn-sm" onClick={install}>
        {t('pwa.install')}
      </button>
      <button
        type="button"
        className="pwa-install-close"
        aria-label={t('pwa.hide')}
        onClick={() => setPromptEvent(null)}
      >
        ✕
      </button>
    </div>
  );
}
