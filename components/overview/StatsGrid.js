'use client';

import { Card, StatCard } from '../ui';

function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

/** Карточки статистики и график активности за 7 дней. */
export default function StatsGrid({ chatData, onTab }) {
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
    <>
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
      </div>
    </>
  );
}
