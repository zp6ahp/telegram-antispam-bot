'use client';

/** Поле Telegram ID администраторов. */
export default function AdminIdsField({ value, onChange }) {
  return (
    <>
      <label className="field-label" htmlFor="setup-ids">
        Ваш Telegram ID <span className="label-opt">необязательно</span>
      </label>
      <input
        id="setup-ids"
        className="input mono"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Например 123456789 (можно несколько через запятую)"
        autoComplete="off"
        spellCheck={false}
      />
      <div className="field-hint">
        Нужен для входа в панель через кнопку в боте. Узнать ID можно у @userinfobot или командой /id
        в боте.
      </div>
    </>
  );
}
