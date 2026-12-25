'use client';

import { useEffect } from 'react';
import { useI18n } from '@/components/i18n/I18nProvider';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    console.error('[admin] render error:', error);
  }, [error]);

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-logo">⚠️</div>
        <h1 className="login-title">{t('error.title')}</h1>
        <p className="login-sub">{t('error.body')}</p>
        <button type="button" className="btn btn-primary btn-block" onClick={reset}>
          {t('error.retry')}
        </button>
      </div>
    </main>
  );
}
