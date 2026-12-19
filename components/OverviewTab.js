'use client';

import { Card, Toggle, Field, TextInput, TextArea, StatCard } from './ui';

function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

function listText(v) {
  return Array.isArray(v) ? v.join('\n') : String(v ?? '');
}

export default function OverviewTab({ chatData, draft, setField, onTab }) {
  const stats = chatData.stats || {};
  const daily = stats.daily || {};
  const series = lastDays(7).map((key) => ({
    key,
    label: `${key.slice(8, 10)}.${key.slice(5, 7)}`,
    messages: daily[key]?.messages || 0,
    spam: daily[key]?.spam || 0,
  }));
  const max = Math.max(1, ...series.map((s) => s.messages));

  return (
    <div className="stack">
      <div className="stats-grid">
        <StatCard icon="📨" label="Сообщений проверено" value={stats.messages} />
        <StatCard icon="🧹" label="Нарушений / удалено" value={stats.spam} tone="danger" />
        <StatCard icon="⚠️" label="Предупреждений выдано" value={stats.warns} tone="warn" />
        <StatCard icon="🔨" label="Наказаний применено" value={stats.punishments} tone="warn" />
        <StatCard icon="✅" label="Капча пройдена" value={stats.captchaPass} tone="ok" />
        <StatCard icon="⛔" label="Капча провалена" value={stats.captchaFail} tone="danger" />
      </div>

      <div className="overview-grid">
        <Card
          title="Активность за 7 дней"
          subtitle="Синие столбцы — проверенные сообщения, красные — нарушения"
          actions={
            <button className="btn btn-ghost btn-sm" onClick={() => onTab('logs')}>
              Журнал →
            </button>
          }
        >
          <div className="chart">
            {series.map((s) => (
              <div className="chart-col" key={s.key}>
                <div className="chart-bars">
                  <div
                    className="chart-bar bar-msg"
                    style={{
                      height: `${s.messages ? Math.max(6, Math.round((s.messages / max) * 100)) : 2}%`,
                    }}
                    title={`${s.messages} сообщений`}
                  />
                  <div
                    className="chart-bar bar-spam"
                    style={{
                      height: `${s.spam ? Math.max(8, Math.round((s.spam / max) * 100)) : 2}%`,
                    }}
                    title={`${s.spam} нарушений`}
                  />
                </div>
                <div className="chart-label">{s.label}</div>
                <div className="chart-num">{s.messages || ''}</div>
              </div>
            ))}
          </div>
        </Card>

        <div className="stack">
          <Card title="Основные переключатели">
            <div className="stack-sm">
              <Toggle
                label="Модерация включена"
                hint="Главный выключатель всех фильтров и капчи"
                checked={draft.enabled}
                onChange={(v) => setField('enabled', v)}
              />
              <Toggle
                label="Не трогать администраторов"
                hint="Администраторы чата не проверяются. Глобальные админы бота и доверенные пользователи не модерируются всегда"
                checked={draft.exemptAdmins}
                onChange={(v) => setField('exemptAdmins', v)}
              />
              <Toggle
                label="Удалять сообщения с нарушениями"
                hint="Если выключить — бот будет только выдавать предупреждения"
                checked={draft.deleteSpam}
                onChange={(v) => setField('deleteSpam', v)}
              />
              <Toggle
                label="Тихий режим"
                hint="Не отправлять в чат уведомления о предупреждениях и наказаниях"
                checked={draft.silentMode}
                onChange={(v) => setField('silentMode', v)}
              />
            </div>
          </Card>

          <Card
            title="Логи и доверенные пользователи"
            subtitle="Куда присылать отчёты о модерации и жалобах"
          >
            <div className="stack-sm">
              <Field
                label="ID канала для логов"
                hint="Например -1001234567890 или @channel_username. Бот должен быть админом канала. Туда приходят все наказания и команды /report."
              >
                <TextInput
                  value={draft.logChannelId}
                  onChange={(v) => setField('logChannelId', v)}
                  placeholder="-1001234567890 или @my_log_channel"
                  mono
                />
              </Field>
              <Field
                label="Доверенные пользователи"
                hint="ID через запятую или с новой строки — этих пользователей бот никогда не модерирует."
              >
                <TextArea
                  value={listText(draft.trustedUsers)}
                  onChange={(v) => setField('trustedUsers', v)}
                  rows={3}
                  placeholder="123456789"
                  mono
                />
              </Field>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
