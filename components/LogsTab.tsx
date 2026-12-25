'use client';
import type { AsbLogEntry } from '@/types/domain.ts';

import { Card } from './ui';
import { filterLabel, logLabel } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { useI18n } from './i18n/I18nProvider';
const TONES: Record<string, string> = {
  delete: 'muted',
  warn: 'warn',
  warn_max: 'danger',
  mute: 'warn',
  unmute: 'ok',
  kick: 'danger',
  ban: 'danger',
  unban: 'ok',
  captcha_pass: 'ok',
  captcha_fail: 'danger',
  report: 'info',
  manual_delete: 'muted',
  settings: 'info',
};

export interface LogsTabProps {
  logs?: AsbLogEntry[] | null;
  onRefresh: () => void | Promise<void>;
  loading?: boolean;
}

export default function LogsTab({ logs, onRefresh, loading = false }: LogsTabProps) {
  const { t, locale } = useI18n();
  const list = Array.isArray(logs) ? logs : [];
  return (
    <div className="stack">
      <Card
        title={t('logs.title')}
        subtitle={t('logs.subtitle')}
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={loading}>
            {loading ? t('common.refreshing') : t('common.refresh')}
          </button>
        }
      >
        {!list.length ? (
          <div className="empty">{t('logs.empty')}</div>
        ) : (
          <div className="log-list">
            {list.map((l) => (
              <div className="log-row" key={`${l.t}-${l.type}-${l.userId ?? 'system'}`}>
                <span className={`pill pill-${TONES[l.type] || 'muted'}`}>
                  {logLabel(l.type, locale) || t('logs.event')}
                </span>
                <div className="log-main">
                  <div className="log-top">
                    <span className="log-user">
                      {l.userName ? l.userName : t('logs.system')}
                      {l.userId ? ` · ID ${l.userId}` : ''}
                    </span>
                    <span className="log-time">{formatDateTime(l.t, { seconds: true, locale })}</span>
                  </div>
                  {l.reason && <div className="log-reason">{l.reason}</div>}
                  {l.snippet && <div className="log-snippet">{t('logs.snippet', { text: l.snippet })}</div>}
                  <div className="log-meta">
                    {l.filter && (
                      <span>{t('logs.filter', { name: filterLabel(l.filter, locale) })}</span>
                    )}
                    {l.minutes ? <span>{t('logs.mute', { minutes: l.minutes })}</span> : null}
                    {l.count ? (
                      <span>{t('logs.warnings', { count: l.count, max: l.max })}</span>
                    ) : null}
                    {l.by && <span>{t('logs.moderator', { name: l.by })}</span>}
                    {l.error && <span className="log-error">{t('logs.error', { error: l.error })}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
