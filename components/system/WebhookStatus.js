'use client';

export default function WebhookStatus({ webhook, bot }) {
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
