'use client';

/** Поля пароля и подтверждения пароля администратора. */
export default function PasswordFields({ password, confirm, onPasswordChange, onConfirmChange }) {
  return (
    <>
      <label className="field-label" htmlFor="setup-password">
        Пароль администратора
      </label>
      <input
        id="setup-password"
        className="input"
        type="password"
        autoFocus
        value={password}
        onChange={(e) => onPasswordChange(e.target.value)}
        placeholder="Минимум 8 символов"
        autoComplete="new-password"
      />

      <label className="field-label" htmlFor="setup-password2">
        Повторите пароль
      </label>
      <input
        id="setup-password2"
        className="input"
        type="password"
        value={confirm}
        onChange={(e) => onConfirmChange(e.target.value)}
        placeholder="Ещё раз"
        autoComplete="new-password"
      />
    </>
  );
}
