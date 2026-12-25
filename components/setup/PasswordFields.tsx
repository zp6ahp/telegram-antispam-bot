'use client';

import { useI18n } from '../i18n/I18nProvider';

/** Поля пароля и подтверждения пароля администратора. */
export interface PasswordFieldsProps {
  password: string;
  confirm: string;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
}

export default function PasswordFields({
  password,
  confirm,
  onPasswordChange,
  onConfirmChange,
}: PasswordFieldsProps) {
  const { t } = useI18n();
  return (
    <>
      <label className="field-label" htmlFor="setup-password">
        {t('setup.password.label')}
      </label>
      <input
        id="setup-password"
        className="input"
        type="password"
        autoFocus
        value={password}
        onChange={(e) => onPasswordChange(e.target.value)}
        placeholder={t('setup.password.placeholder')}
        autoComplete="new-password"
      />

      <label className="field-label" htmlFor="setup-password2">
        {t('setup.password.confirm')}
      </label>
      <input
        id="setup-password2"
        className="input"
        type="password"
        value={confirm}
        onChange={(e) => onConfirmChange(e.target.value)}
        placeholder={t('setup.password.confirmPlaceholder')}
        autoComplete="new-password"
      />
    </>
  );
}
