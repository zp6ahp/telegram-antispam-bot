'use client';

import { useI18n } from '../i18n/I18nProvider';

/** Поле Telegram ID администраторов. */
export interface AdminIdsFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export default function AdminIdsField({ value, onChange }: AdminIdsFieldProps) {
  const { t } = useI18n();
  return (
    <>
      <label className="field-label" htmlFor="setup-ids">
        {t('setup.adminIds.label')} <span className="label-opt">{t('common.optical')}</span>
      </label>
      <input
        id="setup-ids"
        className="input mono"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('setup.adminIds.placeholder')}
        autoComplete="off"
        spellCheck={false}
      />
      <div className="field-hint">{t('setup.adminIds.hint')}</div>
    </>
  );
}
