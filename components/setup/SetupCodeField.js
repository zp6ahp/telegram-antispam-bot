'use client';

/** Поле кода первого входа. */
export default function SetupCodeField({ value, onChange }) {
  return (
    <>
      <label className="field-label" htmlFor="setup-code">
        Код первого входа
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
        Локально по умолчанию — <code>2468</code>; в production требуется{' '}
        <code>FIRST_RUN_PASSWORD</code> или <code>SETUP_SECRET</code>. Код действует только до
        завершения первичной настройки.
      </div>
    </>
  );
}
