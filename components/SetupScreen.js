'use client';

import { useState } from 'react';

export default function SetupScreen({ onDone, onSwitchToLogin, setupCodeConfigured = true }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [adminIds, setAdminIds] = useState('');
  const [botToken, setBotToken] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Пароль должен быть не короче 8 символов.');
      return;
    }
    if (password !== confirm) {
      setError('Пароли не совпадают.');
      return;
    }
    if (!setupCodeConfigured) {
      setError('Код первого входа не настроен в окружении.');
      return;
    }
    if (!setupCode.trim()) {
      setError('Введите код первого входа.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/setup/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, adminIds, botToken, setupCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || 'Не удалось завершить настройку.');
        return;
      }
      onDone?.(data);
    } catch {
      setError('Ошибка сети. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-card login-card-wide">
        <div className="login-logo">🚀</div>
        <h1 className="login-title">Первый запуск</h1>
        <p className="login-sub">
          Создайте администратора бота. Это можно сделать только один раз — пока панель не настроена.
        </p>

        <div className="alert alert-warn">
          {setupCodeConfigured ? (
            <>
              ⚠️ В production код по умолчанию отключён — задайте <code>FIRST_RUN_PASSWORD</code> (или{' '}
              <code>SETUP_SECRET</code>) в переменных окружения. Локально по умолчанию используется{' '}
              <code>2468</code>.
            </>
          ) : (
            <>
              ⛔ Код первого входа не задан в окружении. Мастер настройки отключён — задайте{' '}
              <code>FIRST_RUN_PASSWORD</code> или <code>SETUP_SECRET</code> и перезапустите приложение.
            </>
          )}
        </div>

        <form onSubmit={submit} className="login-form">
          <label className="field-label" htmlFor="setup-password">
            Пароль администратора
          </label>
          <input
            id="setup-password"
            className="input"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Минимум 8 символов"
            autoComplete="new-password"
          />

          <label className="field-label" htmlFor="setup-password2">
            Повторите пароль
          </label>
          <input
            id="setup-password2"
            className="input"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Ещё раз"
            autoComplete="new-password"
          />

          <label className="field-label" htmlFor="setup-ids">
            Ваш Telegram ID <span className="label-opt">необязательно</span>
          </label>
          <input
            id="setup-ids"
            className="input mono"
            value={adminIds}
            onChange={(e) => setAdminIds(e.target.value)}
            placeholder="Например 123456789 (можно несколько через запятую)"
            autoComplete="off"
            spellCheck={false}
          />
          <div className="field-hint">
            Нужен для входа в панель через кнопку в боте. Узнать ID можно у @userinfobot или
            командой /id в боте.
          </div>

          <label className="field-label" htmlFor="setup-token">
            Токен бота <span className="label-opt">необязательно</span>
          </label>
          <input
            id="setup-token"
            className="input mono"
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            placeholder="123456789:AA… от @BotFather"
            autoComplete="new-password"
            spellCheck={false}
          />
          <div className="field-hint">
            Можно вставить сразу: токен проверится через Telegram, сохранится в зашифрованном виде,
            а вебхук настроится автоматически. Позже его можно задать в панели.
          </div>

          <label className="field-label" htmlFor="setup-code">
            Код первого входа
          </label>
          <input
            id="setup-code"
            className="input mono"
            type="password"
            value={setupCode}
            onChange={(e) => setSetupCode(e.target.value)}
            placeholder="2468"
            autoComplete="off"
          />
          <div className="field-hint">
            Локально по умолчанию — <code>2468</code>; в production требуется{' '}
            <code>FIRST_RUN_PASSWORD</code> или <code>SETUP_SECRET</code>. Код действует только до
            завершения первичной настройки.
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <button className="btn btn-primary btn-block" type="submit" disabled={busy || !password || !confirm || !setupCodeConfigured}>
            {busy ? 'Настройка…' : 'Завершить настройку'}
          </button>
        </form>

        <div className="login-tip">
          Уже настроено?{' '}
          <button type="button" className="link-btn" onClick={onSwitchToLogin}>
            Войти с паролем
          </button>
        </div>

        <div className="mobile-hint">
          📱 На смартфоне панель можно установить как приложение: в Chrome — меню ⋮ →
          «Установить приложение», в Safari на iPhone — «Поделиться» → «На экран „Домой“».
        </div>
      </div>
    </main>
  );
}
