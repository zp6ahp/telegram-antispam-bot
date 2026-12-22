'use client';

import { Card, Field, TextInput } from '../ui';
import WebhookStatus from './WebhookStatus';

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
