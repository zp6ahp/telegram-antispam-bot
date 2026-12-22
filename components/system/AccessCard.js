'use client';

import { Card, Field, TextArea } from '../ui';

export default function AccessCard({ system, sysDraft, setSysField }) {
  const pwd = system.password || {};
  const adminCount = system.adminIds?.length || 0;
  return (
    <Card
      title="👑 Доступ к панели"
      subtitle="Кто может управлять ботом и как входить в веб-панель."
    >
      <Field
        label="ID администраторов бота (ADMIN_IDS)"
        hint="Числовые Telegram ID через запятую или с новой строки. Видят все чаты, могут менять эти настройки и открывать панель через /admin. Список из панели заменяет переменную окружения ADMIN_IDS. Свой ID можно узнать командой /id в боте. Не удаляйте свой ID, если входите не по паролю, — иначе потеряете доступ к системным настройкам."
      >
        <div className="status-line">
          <span className={`pill pill-${adminCount ? 'ok' : 'warn'}`}>
            {adminCount ? `Администраторов: ${adminCount}` : 'Список пуст'}
          </span>
          <span className={`pill pill-${system.adminIdsSource === 'panel' ? 'info' : 'muted'}`}>
            {system.adminIdsSource === 'panel'
              ? 'список из панели'
              : system.adminIdsSource === 'env'
                ? 'из переменной ADMIN_IDS'
                : 'не задан'}
          </span>
        </div>
        <TextArea
          mono
          rows={3}
          value={sysDraft.adminIds}
          onChange={(v) => setSysField('adminIds', v)}
          placeholder={'123456789\n987654321'}
        />
      </Field>

      <Field
        label="Новый пароль для входа в браузере"
        hint="Минимум 8 символов. Пустое поле — не менять. После смены пароля все остальные сессии завершаются, текущая сохраняется. Пароль хранится только как scrypt-хэш."
      >
        <div className="status-line">
          <span className={`pill pill-${pwd.panelSet || pwd.envSet ? 'ok' : 'warn'}`}>
            {pwd.panelSet
              ? 'Пароль установлен в панели'
              : pwd.envSet
                ? 'Используется ADMIN_PASSWORD из окружения'
                : 'Пароль не задан'}
          </span>
        </div>
        <div className="form-grid">
          <input
            className="input"
            type="password"
            name="new-password"
            value={sysDraft.newPassword}
            onChange={(e) => setSysField('newPassword', e.target.value)}
            placeholder="Новый пароль"
            autoComplete="new-password"
          />
          <input
            className="input"
            type="password"
            name="new-password-confirm"
            value={sysDraft.newPasswordConfirm}
            onChange={(e) => setSysField('newPasswordConfirm', e.target.value)}
            placeholder="Повторите пароль"
            autoComplete="new-password"
          />
        </div>
      </Field>
    </Card>
  );
}
