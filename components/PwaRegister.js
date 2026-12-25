'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './i18n/I18nProvider';

/**
 * Регистрирует service worker (в production) и показывает кнопку установки
 * приложения, когда браузер предлагает установку PWA (Chrome/Edge/Android).
 */
export default function PwaRegister() {
  const { t } = useI18n();
  const [promptEvent, setPromptEvent] = useState(/** @type {any} */ (null));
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

    const onBeforeInstall = (/** @type {any} */ event) => {
      event.preventDefault();
      setPromptEvent(event);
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
