'use client';

import { useI18n } from '../i18n/I18nProvider';

/** Поле кода первого входа. */
export interface SetupCodeFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export default function SetupCodeField({ value, onChange }: SetupCodeFieldProps) {
  const { t } = useI18n();
  return (
    <>
      <label className="field-label" htmlFor="setup-code">
        {t('setup.code.label')}
      </label>
      <input
        id="setup-code"
        className="input mono"
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="2468"
        autoComplete="off"
      />
      <div className="field-hint">
        {t('setup.code.hint.1')} <code>2468</code>
        {t('setup.code.hint.2')} <code>FIRST_RUN_PASSWORD</code> {t('setup.code.hint.or')}{' '}
        <code>SETUP_SECRET</code>
        {t('setup.code.hint.3')}
      </div>
    </>
  );
}
