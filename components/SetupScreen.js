'use client';

import SetupForm from './setup/SetupForm';

export default function SetupScreen({ onDone, onSwitchToLogin, setupCodeConfigured = true }) {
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

        <SetupForm setupCodeConfigured={setupCodeConfigured} onDone={onDone} />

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
