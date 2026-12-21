'use client';

import { useState } from 'react';

export default function LoginScreen({ onLoggedIn, notice }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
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
        setError(data.error || 'Не удалось войти.');
        return;
      }
      onLoggedIn?.();
    } catch {
      setError('Ошибка сети. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-logo">🛡️</div>
        <h1 className="login-title">AntiSpam Bot</h1>
        <p className="login-sub">Панель управления Telegram-ботом-модератором</p>

        {notice && <div className="alert alert-warn">{notice}</div>}

        <form onSubmit={submit} className="login-form">
          <label className="field-label" htmlFor="login-password">
            Пароль администратора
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
            {busy ? 'Вход…' : 'Войти'}
          </button>
        </form>

        <div className="login-tip">
          💡 Открыть панель без пароля можно из Telegram: отправьте <code>/admin</code> боту в личном
          чате и нажмите кнопку «Открыть панель». Администраторы чатов сначала получают доступ через
          команду <code>/settings</code> в группе.
        </div>

        <div className="mobile-hint">
          📱 На смартфоне панель можно установить как приложение: в Chrome — меню ⋮ →
          «Установить приложение», в Safari на iPhone — «Поделиться» → «На экран „Домой“».
        </div>
      </div>
    </main>
  );
}
