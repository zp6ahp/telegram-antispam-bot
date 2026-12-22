'use client';

import { Card, Field, TextInput } from '../ui';

function WebhookStatus({ webhook, bot }) {
  if (!bot.botTokenSet) {
    return <div className="alert alert-warn">Токен бота не задан — вебхук ещё не настроен.</div>;
  }
  if (!webhook || (!webhook.ok && webhook.reason === 'no_token')) {
    return <div className="alert alert-warn">Токен бота не задан — вебхук ещё не настроен.</div>;
  }
  if (!webhook.ok) {
    return <div className="alert alert-error">{webhook.message || 'Не удалось получить статус вебхука.'}</div>;
  }
  const info = webhook.info || {};
  if (webhook.connected) {
    return (
      <div className="alert alert-ok">
        <div>
          <b>Вебхук подключён и указывает на это приложение</b>
          <div className="status-note">
            <code>{info.url}</code>
          </div>
          <div className="status-note">
            Ожидает обновлений: {info.pending_update_count}.{' '}
            {info.last_error_message
              ? `Последняя ошибка доставки: ${info.last_error_message}`
              : 'Ошибок доставки нет.'}
          </div>
          {webhook.hasSecret === false && (
            <div className="status-note">⚠️ Секрет вебхука не задан — вебхук не будет принимать запросы. Сохраните секрет и примените вебхук заново.</div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="alert alert-warn">
      <div>
        <b>Вебхук не подключён к этому приложению</b>
        {info.url ? (
          <div className="status-note">
            Сейчас в Telegram указан: <code>{info.url}</code>
          </div>
        ) : null}
        <div className="status-note">
          Ожидаемый адрес: <code>{webhook.expectedUrl || 'не задан (укажите APP_URL)'}</code>. Нажмите
          «Применить вебхук».
        </div>
        {info.last_error_message && (
          <div className="status-note">Последняя ошибка: {info.last_error_message}</div>
        )}
      </div>
    </div>
  );
}

export default function WebhookCard({ system, sysDraft, setSysField, onApplyWebhook, onRefresh, webhookBusy }) {
  const bot = system.bot || {};
  const ws = system.webhookSecret || {};
  return (
    <Card
      title="🌐 Вебхук и адрес приложения"
      subtitle="Telegram присылает обновления на https://<адрес>/api/webhook."
      actions={
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onApplyWebhook}
            disabled={webhookBusy || !bot.botTokenSet || !ws.set}
          >
            {webhookBusy ? 'Применение…' : 'Применить вебхук'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={webhookBusy}>
            Обновить статус
          </button>
        </div>
      }
    >
      <WebhookStatus webhook={system.webhook} bot={bot} />
      <div className="field-hint">
        Кнопка использует уже сохранённые токен и секрет вебхука. Если вы изменили поля на этой
        странице — сначала нажмите «Сохранить»: вебхук применится автоматически.
      </div>

      <Field
        label="Публичный адрес приложения (APP_URL)"
        hint="По умолчанию определяется автоматически (домен Vercel). Укажите свой домен, если используете кастомный. Должен начинаться с https://. Пустое поле — автоопределение."
      >
        <TextInput
          value={sysDraft.appUrl}
          onChange={(v) => setSysField('appUrl', v)}
          placeholder={system.detectedAppUrl || 'https://my-bot.vercel.app'}
          mono
        />
      </Field>
      <div className="status-line">
        <span className="status-note">
          Сейчас используется: <code>{system.appUrl || 'не задан'}</code>
        </span>
        <span className={`pill pill-${system.appUrlSource === 'panel' ? 'info' : 'muted'}`}>
          {system.appUrlSource === 'panel'
            ? 'адрес из панели'
            : system.appUrlSource === 'env'
              ? 'переменная окружения / Vercel'
              : 'не задан'}
        </span>
      </div>
    </Card>
  );
}
