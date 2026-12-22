'use client';

import { Card, Field } from '../ui';
import SecretInput from './SecretInput';
import { sourceLabel } from './shared';

export default function SecretsCard({ system, sysDraft, setSysField, onGenerateSecret }) {
  const ws = system.webhookSecret || {};
  const ss = system.setupSecret || {};
  const cas = system.cas || {};
  return (
    <Card
      title="🔐 Секреты"
      subtitle="Секрет вебхука проверяет, что запросы приходят от Telegram. Секрет настройки защищает /api/setup, /api/cron и /api/cron/ads. Сгенерированный секрет можно показать/скопировать кнопками до нажатия «Сохранить» — после сохранения он больше не показывается."
    >
      <Field
        label="Секрет вебхука Telegram"
        hint={
          <>
            <span className="hint-lead">
              Проверяет, что запросы приходят от Telegram, а не от чужих. Менять не нужно.
            </span>{' '}
            8–256 символов: латиница, цифры, «_» и «-». Генерируется автоматически при первичной
            настройке. После изменения сохраните настройки — вебхук будет применён заново.
          </>
        }
      >
        <div className="status-line">
          <span className={`pill pill-${ws.set ? 'ok' : 'warn'}`}>
            {ws.set ? 'Секрет задан' : 'Секрет не задан'}
          </span>
          <span className={`pill pill-${ws.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(ws.source)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="webhook-secret"
            value={sysDraft.webhookSecret}
            onChange={(v) => setSysField('webhookSecret', v)}
            placeholder={ws.set ? 'Скрыт — введите новый, чтобы заменить' : 'Сгенерируйте секрет'}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onGenerateSecret('webhookSecret')}
          >
            Сгенерировать
          </button>
        </div>
      </Field>

      <Field
        label="Секрет настройки и cron (SETUP_SECRET)"
        hint={
          <>
            <span className="hint-lead">
              Пароль для cron-ссылок (реклама по расписанию). Если пусто — берётся секрет вебхука.
            </span>{' '}
            Технически: /api/setup?secret=…, /api/cron?secret=…, /api/cron/ads?secret=… (также
            подходит заголовок Authorization: Bearer).
          </>
        }
      >
        <div className="status-line">
          <span className={`pill pill-${ss.set ? 'ok' : 'warn'}`}>
            {ss.set ? 'Секрет задан' : 'Секрет не задан'}
          </span>
          <span className={`pill pill-${ss.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(ss.source)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="setup-secret"
            value={sysDraft.setupSecret}
            onChange={(v) => setSysField('setupSecret', v)}
            placeholder={ss.set ? 'Скрыт — введите новый, чтобы заменить' : 'Необязательно'}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onGenerateSecret('setupSecret')}
          >
            Сгенерировать
          </button>
        </div>
      </Field>
      <Field
        label="CAS API key (Combot Anti-Spam)"
        hint="Бесплатный ключ из личного кабинета combot.org: войдите через Telegram → Settings → API key (если ключа нет — Reset API key). Нужен для проверки новых участников по мировой базе CAS; LOLS работает без ключа. Ключ хранится только в зашифрованном виде."
      >
        <div className="status-line">
          <span className={`pill pill-${cas.keySet ? 'ok' : 'warn'}`}>
            {cas.keySet ? 'Ключ задан' : 'Ключ не задан'}
          </span>
          <span className={`pill pill-${cas.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(cas.source)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="cas-api-key"
            value={sysDraft.casApiKey}
            onChange={(v) => setSysField('casApiKey', v)}
            placeholder={cas.keySet ? 'Скрыт — введите новый, чтобы заменить' : 'Ключ Combot API (необязательно)'}
          />
        </div>
      </Field>
    </Card>
  );
}
