'use client';

import { useState } from 'react';
import PasswordFields from './PasswordFields';
import AdminIdsField from './AdminIdsField';
import BotTokenField from './BotTokenField';
import SetupCodeField from './SetupCodeField';
import { validateSetupForm, buildSetupPayload } from './setupValidation';

export default function SetupForm({ setupCodeConfigured = true, onDone }) {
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
    const validated = validateSetupForm({ password, confirm, setupCode, setupCodeConfigured });
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/setup/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildSetupPayload({ password, adminIds, botToken, setupCode })),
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
    <form onSubmit={submit} className="login-form">
      <PasswordFields
        password={password}
        confirm={confirm}
        onPasswordChange={setPassword}
        onConfirmChange={setConfirm}
      />
      <AdminIdsField value={adminIds} onChange={setAdminIds} />
      <BotTokenField value={botToken} onChange={setBotToken} />
      <SetupCodeField value={setupCode} onChange={setSetupCode} />

      {error && <div className="alert alert-error">{error}</div>}

      <button
        className="btn btn-primary btn-block"
        type="submit"
        disabled={busy || !password || !confirm || !setupCodeConfigured}
      >
        {busy ? 'Настройка…' : 'Завершить настройку'}
      </button>
    </form>
  );
}
