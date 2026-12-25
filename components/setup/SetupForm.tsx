'use client';

import { useState, type FormEvent } from 'react';
import PasswordFields from './PasswordFields';
import AdminIdsField from './AdminIdsField';
import BotTokenField from './BotTokenField';
import SetupCodeField from './SetupCodeField';
import { validateSetupForm, buildSetupPayload } from './setupValidation';
import { useI18n } from '../i18n/I18nProvider';

export interface SetupFormProps {
  setupCodeConfigured?: boolean;
  onDone?: (result: unknown) => void | Promise<void>;
}

export default function SetupForm({ setupCodeConfigured = true, onDone }: SetupFormProps) {
  const { t, locale } = useI18n();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [adminIds, setAdminIds] = useState('');
  const [botToken, setBotToken] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const validated = validateSetupForm({ password, confirm, setupCode, setupCodeConfigured, locale });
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
        setError(data.error || t('setup.form.failed'));
        return;
      }
      onDone?.(data);
    } catch {
      setError(t('common.networkError'));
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
        {busy ? t('setup.form.submitting') : t('setup.form.submit')}
      </button>
    </form>
  );
}
