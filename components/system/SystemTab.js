'use client';

import BotCard from './BotCard';
import SecretsCard from './SecretsCard';
import CronCard from './CronCard';
import WebhookCard from './WebhookCard';
import AccessCard from './AccessCard';
import SecurityCard from './SecurityCard';

export default function SystemTab({
  system,
  sysDraft,
  setSysField,
  onGenerateSecret,
  onApplyWebhook,
  onRefresh,
  webhookBusy,
}) {
  return (
    <div className="stack">
      {system.storage && !system.storage.configured && (
        <div className="alert alert-error">
          ⚠️ Redis не настроен — на Vercel настройки и статистика не будут сохраняться между
          запросами. Подключите Upstash Redis / Vercel KV и задайте переменные{' '}
          <code>UPSTASH_REDIS_REST_URL</code> / <code>UPSTASH_REDIS_REST_TOKEN</code> (или{' '}
          <code>KV_REST_API_URL</code> / <code>KV_REST_API_TOKEN</code>). Эти ключи хранятся только
          в переменных окружения — без них негде безопасно хранить конфигурацию.
        </div>
      )}

      {system.secretsUnreadable && (
        <div className="alert alert-warn">
          Не удалось расшифровать сохранённые секреты (изменился ключ шифрования или токен Redis).
          Введите токен бота, секреты и новый пароль заново.
        </div>
      )}

      <BotCard system={system} sysDraft={sysDraft} setSysField={setSysField} />
      <SecretsCard
        system={system}
        sysDraft={sysDraft}
        setSysField={setSysField}
        onGenerateSecret={onGenerateSecret}
      />
      <CronCard initialCron={system.cron} serverNow={system.serverNow} appUrl={system.appUrl} />
      <WebhookCard
        system={system}
        sysDraft={sysDraft}
        setSysField={setSysField}
        onApplyWebhook={onApplyWebhook}
        onRefresh={onRefresh}
        webhookBusy={webhookBusy}
      />
      <AccessCard system={system} sysDraft={sysDraft} setSysField={setSysField} />
      <SecurityCard system={system} />
    </div>
  );
}
