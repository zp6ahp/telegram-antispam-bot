'use client';

import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';

export interface SecretInputProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

function SecretInput({ name, value, onChange, placeholder }: SecretInputProps) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };
  return (
    <>
      <input
        className="input mono"
        type={show ? 'text' : 'password'}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="new-password"
        spellCheck={false}
      />
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setShow((v) => !v)}
        disabled={!value}
        title={show ? t('common.hide') : t('common.show')}
        aria-label={show ? t('common.hide') : t('common.show')}
      >
        {show ? '🙈' : '👁'}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={copy}
        disabled={!value}
      >
        {copied ? t('common.copied') : t('common.copy')}
      </button>
    </>
  );
}
export default SecretInput;
