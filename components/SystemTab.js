'use client';

import { useState } from 'react';
import { Card, Field, TextInput, TextArea } from './ui';

const SOURCE_LABELS = {
  panel: 'сохранён в панели',
  env: 'из переменных окружения',
  webhook: 'секрет вебхука',
  none: 'не задан',
};

function sourceLabel(source) {
  return SOURCE_LABELS[source] || SOURCE_LABELS.none;
}

function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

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
            <div className="status-note">⚠️ Секрет вебхука не задан — входящие запросы не проверяются.</div>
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

export default function SystemTab({
  system,
  sysDraft,
  setSysField,
  onGenerateSecret,
  onApplyWebhook,
  onRefresh,
  webhookBusy,
}) {
  const bot = system.bot || {};
  const ws = system.webhookSecret || {};
  const ss = system.setupSecret || {};
  const cas = system.cas || {};
  const pwd = system.password || {};
  const adminCount = system.adminIds?.length || 0;
  const [copiedCron, setCopiedCron] = useState(false);
  const baseUrl = (
    system.appUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const cronUrl = `${baseUrl}/api/cron/ads`;
  const copyCronUrl = async () => {
    try {
      await navigator.clipboard.writeText(cronUrl);
      setCopiedCron(true);
      setTimeout(() => setCopiedCron(false), 2000);
    } catch {
      /* ignore */
    }
  };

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

      <Card
        title="🤖 Telegram-бот"
        subtitle="Токен от @BotFather. Он только принимается сервером, шифруется и больше никогда не показывается в панели, API и логах."
      >
        <div className="status-line">
          <span className={`pill pill-${bot.botTokenSet ? 'ok' : 'warn'}`}>
            {bot.botTokenSet ? 'Токен задан' : 'Токен не задан'}
          </span>
          <span className={`pill pill-${bot.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(bot.source)}
          </span>
          {bot.botUsername && (
            <span className="status-note">
              @{bot.botUsername}
              {bot.botId ? ` · ID ${bot.botId}` : ''}
            </span>
          )}
        </div>
        <Field
          label="Токен бота (только для записи)"
          hint="После сохранения поле всегда пустое: токен нельзя посмотреть или получить через API. Пустое поле — оставить текущий токен. Новый токен проверяется через getMe перед сохранением."
        >
          <input
            className="input mono"
            type="password"
            name="bot-token"
            value={sysDraft.botToken}
            onChange={(e) => setSysField('botToken', e.target.value)}
            placeholder={
              bot.botTokenSet
                ? 'Сохранён и скрыт — введите новый, чтобы заменить'
                : '123456789:AA…'
            }
            autoComplete="new-password"
            spellCheck={false}
          />
        </Field>
      </Card>

      <Card
        title="🔐 Секреты"
        subtitle="Секрет вебхука проверяет, что запросы приходят от Telegram. Секрет настройки защищает /api/setup, /api/cron и /api/cron/ads."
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
            <input
              className="input mono"
              type="password"
              name="webhook-secret"
              value={sysDraft.webhookSecret}
              onChange={(e) => setSysField('webhookSecret', e.target.value)}
              placeholder={ws.set ? 'Скрыт — введите новый, чтобы заменить' : 'Сгенерируйте секрет'}
              autoComplete="new-password"
              spellCheck={false}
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
            <input
              className="input mono"
              type="password"
              name="setup-secret"
              value={sysDraft.setupSecret}
              onChange={(e) => setSysField('setupSecret', e.target.value)}
              placeholder={ss.set ? 'Скрыт — введите новый, чтобы заменить' : 'Необязательно'}
              autoComplete="new-password"
              spellCheck={false}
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
          <input
            className="input mono"
            type="password"
            name="cas-api-key"
            value={sysDraft.casApiKey}
            onChange={(e) => setSysField('casApiKey', e.target.value)}
            placeholder={cas.keySet ? 'Скрыт — введите новый, чтобы заменить' : 'Ключ Combot API (необязательно)'}
            autoComplete="new-password"
            spellCheck={false}
          />
        </Field>
      </Card>

      <Card
        title="⏰ Cron"
        subtitle="Автозапуск рекламных постов по расписанию и их автоудаления через внешний cron (cron-job.org). Без него расписание не отправляется, а кнопка «Отправить сейчас» в разделе «Реклама» работает всегда."
      >
        <div className="field">
          <div className="field-label">URL для cron (cron-job.org, каждую минуту)</div>
          <div className="code-row">
            <code>{cronUrl}?secret=ВАШ_СЕКРЕТ</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyCronUrl}>
              {copiedCron ? 'Скопировано ✓' : 'Копировать URL'}
            </button>
          </div>
          <div className="field-hint">
            Вместо <code>ВАШ_СЕКРЕТ</code> подставьте значение поля «Секрет настройки и cron» выше
            (если оно не задано — используется секрет вебхука). В cron-job.org создайте задание: URL
            выше, интервал «каждую минуту», метод GET. Эндпоинт вернёт JSON вида{' '}
            <code>{'{'}"ok":true,"sent":0,"deleted":0{'}'}</code>.
          </div>
        </div>
      </Card>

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

      <Card title="🛡️ Безопасность">
        <ul className="security-list">
          <li>
            Токен бота и секреты хранятся в зашифрованном виде (AES-256-GCM). Ключ выводится из{' '}
            <code>CONFIG_ENCRYPTION_KEY</code> / <code>SESSION_SECRET</code>, а если они не заданы —
            из токена Redis REST (он уже обязателен в переменных окружения). Дамп одного Redis без
            переменных окружения секретов не раскрывает.
          </li>
          <li>
            Секретные поля работают «только на запись»: API возвращает лишь флаги «задан» и
            источник, после сохранения поля очищаются, значения не попадают в ответы и логи.
          </li>
          <li>
            Пароль хранится как scrypt-хэш; смена пароля увеличивает версию авторизации и завершает
            остальные сессии. Права администратора и доступ к чатам проверяются по текущей
            конфигурации на каждом запросе, а не берутся из cookie.
          </li>
          <li>
            Ответы API отдаются с <code>Cache-Control: no-store</code>; вход и первичная настройка
            ограничены по числу попыток с одного IP.
          </li>
        </ul>
        <div className="field-hint">
          Обновлено:{' '}
          {system.updatedAt ? `${formatDateTime(system.updatedAt)} (${system.updatedBy || '—'})` : '—'}
        </div>
      </Card>
    </div>
  );
}
