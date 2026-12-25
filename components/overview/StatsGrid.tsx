'use client';
import type { AsbChatStats, AsbDailyStats } from '@/types/domain.ts';
import type { AsbChatData } from '@/types/ui.ts';

import { Card, StatCard } from '../ui';
import { useI18n } from '../i18n/I18nProvider';

function lastDays(n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

/** Карточки статистики и график активности за 7 дней. */
export default function StatsGrid({ chatData, onTab }: { chatData: AsbChatData; onTab: (tab: string) => void }) {
  const { t } = useI18n();
  const stats: AsbChatStats = chatData.stats || ({} as AsbChatStats);
  const daily: Record<string, AsbDailyStats> = stats.daily || {};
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
        <StatCard icon="📨" label={t('stats.messages')} value={stats.messages} />
        <StatCard icon="🧹" label={t('stats.spam')} value={stats.spam} tone="danger" />
        <StatCard icon="⚠️" label={t('stats.warns')} value={stats.warns} tone="warn" />
        <StatCard icon="🔨" label={t('stats.punishments')} value={stats.punishments} tone="warn" />
        <StatCard icon="✅" label={t('stats.captchaPass')} value={stats.captchaPass} tone="ok" />
        <StatCard icon="⛔" label={t('stats.captchaFail')} value={stats.captchaFail} tone="danger" />
      </div>

      <div className="overview-grid">
        <Card
          title={t('stats.activity.title')}
          subtitle={t('stats.activity.subtitle')}
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onTab('logs')}>
              {t('stats.activity.log')}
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
                    title={t('stats.chart.messages', { n: s.messages })}
                  />
                  <div
                    className="chart-bar bar-spam"
                    style={{
                      height: `${s.spam ? Math.max(8, Math.round((s.spam / max) * 100)) : 2}%`,
                    }}
                    title={t('stats.chart.spam', { n: s.spam })}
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
