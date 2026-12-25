'use client';
import type { AsbAd } from '@/types/domain.ts';

import { adStatus, describeSchedule, formatDateTime } from './adsFormat';
import { useI18n } from '../i18n/I18nProvider';

export interface AdCardProps {
  ad: AsbAd;
  isBusy: boolean;
  onSend: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onForceSend?: () => void;
}

export default function AdCard({ ad, isBusy, onSend, onToggle, onEdit, onRemove, onForceSend }: AdCardProps) {
  const { t, locale } = useI18n();
  const status = adStatus(ad, locale);
  const stoppedByErrors = ad.enabled === false && Number(ad.retryCount) > 0;
  return (
    <div className="ad-card">
      <div className="ad-head">
        <div className="ad-title-wrap">
          <div className="ad-title">{ad.name || t('common.unnamed')}</div>
          <div className="ad-schedule">{describeSchedule(ad.schedule, locale)}</div>
        </div>
        <span className={`pill pill-${status.tone}`}>{status.label}</span>
      </div>
      <div className="ad-text">{ad.text}</div>
      <div className="ad-meta">
        {ad.enabled && ad.nextRunAt ? (
          <span>{t('ads.nextSend', { time: formatDateTime(ad.nextRunAt, locale) })}</span>
        ) : null}
        <span>{t('ads.sentCount', { n: Number(ad.sentCount) || 0 })}</span>
        {ad.lastRunAt ? <span>{t('ads.lastSent', { time: formatDateTime(ad.lastRunAt, locale) })}</span> : null}
        {ad.photoUrl ? <span>{t('ads.withPhoto')}</span> : null}
        {ad.buttonUrl ? <span>{t('ads.withButton')}</span> : null}
        {ad.pin ? <span>{t('ads.pinBadge')}</span> : null}
        {Number(ad.deleteAfterMinutes) > 0 ? (
          <span>{t('ads.autoDelete', { n: ad.deleteAfterMinutes })}</span>
        ) : null}
        {stoppedByErrors ? <span>{t('ads.stoppedByErrors', { n: ad.retryCount })}</span> : null}
        {ad.manualInFlight ? (
          <span className="pill pill-warn" title={t('ads.pendingSendTitle')}>
            {t('ads.pendingSend')}
          </span>
        ) : null}
      </div>
      {ad.lastError && <div className="ad-error">{t('common.error')}: {ad.lastError}</div>}
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={onSend} disabled={isBusy}>
          {isBusy ? '…' : t('ads.sendNow')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onToggle} disabled={isBusy}>
          {ad.enabled !== false ? t('ads.pause') : stoppedByErrors ? t('ads.retry') : t('ads.resume')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit} disabled={isBusy}>
          {t('common.edit')}
        </button>
        <button type="button" className="btn btn-ghost btn-danger-ghost btn-sm" onClick={onRemove} disabled={isBusy}>
          {t('common.delete')}
        </button>
        {ad.manualInFlight && onForceSend && (
          <button type="button" className="btn btn-ghost btn-danger-ghost btn-sm" onClick={onForceSend} disabled={isBusy}>
            {t('ads.resetStuck')}
          </button>
        )}
      </div>
    </div>
  );
}
