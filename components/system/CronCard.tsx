'use client';
import type { AsbCronHeartbeat } from '@/types/domain.ts';

import { useState } from 'react';
import { Card } from '../ui';
import { formatAgo, formatDateTime } from './shared';
import useCronStatus from './useCronStatus';
import { useI18n } from '../i18n/I18nProvider';

export interface CronCardProps {
  initialCron?: AsbCronHeartbeat | null;
  serverNow?: number;
  appUrl?: string;
}

const CRON_HEADER_NAME = 'X-Cron-Secret';

export default function CronCard({ initialCron, serverNow, appUrl }: CronCardProps) {
  const { t, locale } = useI18n();
  const [copiedField, setCopiedField] = useState('');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const { cronInfo, cronBusy, cronError, currentServerNow, refreshCron } = useCronStatus({
    initialCron,
    serverNow,
  });
  const cronElapsed = cronInfo?.at ? Math.max(0, currentServerNow - cronInfo.at) : null;
  const cronStale = cronElapsed !== null && cronElapsed > 150000;
  const cronTone = !cronInfo?.at ? 'warn' : cronInfo.ok === false || cronStale ? 'danger' : 'ok';
  const cronLabel = !cronInfo?.at
    ? t('system.cron.never')
    : cronStale
      ? t('system.cron.notResponding')
      : cronInfo.ok === false
        ? t('system.cron.lastError')
        : t('system.cron.working');

  const baseUrl = (
    appUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const cronUrl = `${baseUrl}/api/cron/ads`;
  const headerValue = secret.trim() || t('system.cron.secretPlaceholder');
  const copyText = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      /* ignore */
    }
  };
  const focusSetupSecret = () => {
    const el = document.querySelector<HTMLInputElement>('input[name="setup-secret"]');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
  };

  return (
    <Card
      title={t('system.cron.title')}
      subtitle={t('system.cron.subtitle')}
      actions={
        <button type="button" className="btn btn-ghost btn-sm" onClick={refreshCron} disabled={cronBusy}>
          {cronBusy ? t('common.refreshing') : t('common.refresh')}
        </button>
      }
    >
      <div className="cron-status">
        <div className="status-line">
          <span className={`pill pill-${cronTone}`}>{cronLabel}</span>
          {cronInfo?.at ? (
            <span className="status-note">
              {t('system.cron.lastBeat')} <b>{formatDateTime(cronInfo.at, locale)}</b> ·{' '}
              <b>{formatAgo(cronElapsed, locale)}</b>
            </span>
          ) : (
            <span className="status-note">{t('system.cron.firstRunHint')}</span>
          )}
        </div>
        {cronInfo?.at ? (
          <div className="field-hint">
            {t('system.cron.stats.runs', { n: Number(cronInfo.runs) || 0 })} ·{' '}
            {t('system.cron.stats.sent', { n: Number(cronInfo.sent) || 0 })} ·{' '}
            {t('system.cron.stats.failed', { n: Number(cronInfo.failed) || 0 })} ·{' '}
            {t('system.cron.stats.deleted', { n: Number(cronInfo.deleted) || 0 })}
            {cronInfo.locked ? ` · ${t('system.cron.locked')}` : ''}
            {Number(cronInfo.skipped) > 0
              ? ` · ${t('system.cron.skipped', { n: Number(cronInfo.skipped) })}`
              : ''}
            {Number(cronInfo.recovered) > 0
              ? ` · ${t('system.cron.recovered', { n: Number(cronInfo.recovered) })}`
              : ''}
            {Number(cronInfo.recoveredTotal) > 0
              ? ` · ${t('system.cron.recoveredTotal', { n: Number(cronInfo.recoveredTotal) })}`
              : ''}
            {Number(cronInfo.skippedTotal) > 0
              ? ` · ${t('system.cron.skippedTotal', { n: Number(cronInfo.skippedTotal) })}`
              : ''}
            {cronInfo.legacyAuth === false ? ` · ${t('system.cron.authHeader')}` : ''}
          </div>
        ) : null}
        {cronInfo?.error ? (
          <div className="ad-error">{t('system.cron.error', { error: cronInfo.error })}</div>
        ) : null}
        {cronInfo?.alert ? (
          <div className="alert alert-warn">
            {Number(cronInfo.consecutiveSkipped) > 0
              ? t('api.ads.duplicateSkippedAlert', { n: Number(cronInfo.consecutiveSkipped) })
              : cronInfo.alert}
          </div>
        ) : null}
        {cronInfo?.legacyAuth === true ? (
          <div className="alert alert-warn">{t('system.cron.legacyAuthWarning')}</div>
        ) : null}
        {cronError ? <div className="alert alert-warn">{cronError}</div> : null}
        {cronStale ? <div className="alert alert-warn">{t('system.cron.stale')}</div> : null}
      </div>
      <div className="field">
        <div className="field-label">{t('system.cron.urlLabel')}</div>
        <div className="code-row">
          <code>POST {cronUrl}</code>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => copyText(cronUrl, 'url')}
          >
            {copiedField === 'url' ? t('common.copied') : t('system.cron.copyUrl')}
          </button>
        </div>
      </div>
      <div className="field">
        <div className="field-label">{t('system.cron.secretLabel')}</div>
        <div className="input-row">
          <input
            className="input mono"
            type={showSecret ? 'text' : 'password'}
            name="cron-secret"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={t('system.cron.secretInputPlaceholder')}
            autoComplete="new-password"
            spellCheck={false}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowSecret((v) => !v)}
            aria-label={showSecret ? t('common.hide') : t('common.show')}
            title={showSecret ? t('common.hide') : t('common.show')}
          >
            {showSecret ? '🙈' : '👁'}
          </button>
        </div>
        <div className="field-hint">{t('system.cron.secretHint')}</div>
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={focusSetupSecret}>
            {t('system.cron.openSecrets')}
          </button>
        </div>
      </div>
      <div className="field">
        <div className="field-label">{t('system.cron.headerLabel')}</div>
        <div className="code-row">
          <span className="status-note">{t('system.cron.headerNameLabel')}</span>
          <code>{CRON_HEADER_NAME}</code>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => copyText(CRON_HEADER_NAME, 'name')}
          >
            {copiedField === 'name' ? t('common.copied') : t('system.cron.copyName')}
          </button>
        </div>
        <div className="code-row" style={{ marginTop: 8 }}>
          <span className="status-note">{t('system.cron.headerValueLabel')}</span>
          <code>{headerValue}</code>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => copyText(headerValue, 'value')}
          >
            {copiedField === 'value' ? t('common.copied') : t('system.cron.copyValue')}
          </button>
        </div>
        <div className="field-hint">{t('system.cron.headerHint')}</div>
      </div>
      <div className="field">
        <div className="field-label">{t('system.cron.stepsTitle')}</div>
        <ol className="cron-steps">
          <li>{t('system.cron.step1')}</li>
          <li>{t('system.cron.step2')}</li>
          <li>{t('system.cron.step3')}</li>
          <li>{t('system.cron.step4')}</li>
          <li>{t('system.cron.step5')}</li>
          <li>
            {t('system.cron.step6')} <code>{'{"ok":true,"sent":0,"deleted":0}'}</code>
          </li>
          <li>{t('system.cron.step7')}</li>
          <li>{t('system.cron.step8')}</li>
        </ol>
        <div className="field-hint">{t('system.cron.altAuthHint')}</div>
      </div>
    </Card>
  );
}
