'use client';

/** Поле токена бота (необязательно). */
export default function BotTokenField({ value, onChange }) {
  return (
    <>
      <label className="field-label" htmlFor="setup-token">
        Токен бота <span className="label-opt">необязательно</span>
      </label>
      <input
        id="setup-token"
        className="input mono"
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="123456789:AA… от @BotFather"
        autoComplete="new-password"
        spellCheck={false}
      />
      <div className="field-hint">
        Можно вставить сразу: токен проверится через Telegram, сохранится в зашифрованном виде, а
        вебхук настроится автоматически. Позже его можно задать в панели.
      </div>
    </>
  );
}
