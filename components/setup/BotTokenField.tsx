'use client';

import { useI18n } from '../i18n/I18nProvider';

/** Поле токена бота (необязательно). */
export interface BotTokenFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export default function BotTokenField({ value, onChange }: BotTokenFieldProps) {
  const { t } = useI18n();
  return (
    <>
      <label className="field-label" htmlFor="setup-token">
        {t('setup.botToken.label')} <span className="label-opt">{t('common.optical')}</span>
      </label>
      <input
        id="setup-token"
        className="input mono"
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('setup.botToken.placeholder')}
        autoComplete="new-password"
        spellCheck={false}
      />
      <div className="field-hint">{t('setup.botToken.hint')}</div>
    </>
  );
}
