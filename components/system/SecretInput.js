'use client';

import { useState } from 'react';

function SecretInput({ name, value, onChange, placeholder }) {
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
        title={show ? 'Скрыть' : 'Показать'}
        aria-label={show ? 'Скрыть' : 'Показать'}
      >
        {show ? '🙈' : '👁'}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={copy}
        disabled={!value}
      >
        {copied ? 'Скопировано ✓' : 'Копировать'}
      </button>
    </>
  );
}
export default SecretInput;
