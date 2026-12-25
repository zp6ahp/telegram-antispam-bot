'use client';

import { useState, type FormEvent } from 'react';
import LanguageSwitcher from './i18n/LanguageSwitcher';
import { useI18n } from './i18n/I18nProvider';

export interface LoginScreenProps {
  onLoggedIn?: () => void | Promise<void>;
  notice?: string;
}

export default function LoginScreen({ onLoggedIn, notice }: LoginScreenProps) {
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || t('login.failed'));
        return;
      }
      onLoggedIn?.();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-card">
        <LanguageSwitcher className="login-lang" />
        <div className="login-logo">🛡️</div>
        <h1 className="login-title">AntiSpam Bot</h1>
        <p className="login-sub">{t('login.subtitle')}</p>

        {notice && <div className="alert alert-warn">{notice}</div>}

        <form onSubmit={submit} className="login-form">
          <label className="field-label" htmlFor="login-password">
            {t('login.passwordLabel')}
          </label>
          <input
            id="login-password"
            className="input"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="ADMIN_PASSWORD"
            autoComplete="current-password"
          />
          {error && <div className="alert alert-error">{error}</div>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy || !password}>
            {busy ? t('login.signingIn') : t('login.signIn')}
          </button>
        </form>

        <div className="login-tip">
          {t('login.tip.1')} <code>/admin</code> {t('login.tip.2')} «{t('login.tip.openPanel')}».{' '}
          {t('login.tip.3')} <code>/settings</code> {t('login.tip.group')}
        </div>

        <div className="mobile-hint">{t('mobile.hint')}</div>
      </div>
    </main>
  );
}
