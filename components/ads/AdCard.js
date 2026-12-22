'use client';

import { adStatus, describeSchedule, formatDateTime } from './adsFormat';

export default function AdCard({ ad, isBusy, onSend, onToggle, onEdit, onRemove, onForceSend }) {
  const status = adStatus(ad);
  const stoppedByErrors = ad.enabled === false && Number(ad.retryCount) > 0;
  return (
    <div className="ad-card">
      <div className="ad-head">
        <div className="ad-title-wrap">
          <div className="ad-title">{ad.name || 'Без названия'}</div>
          <div className="ad-schedule">{describeSchedule(ad.schedule)}</div>
        </div>
        <span className={`pill pill-${status.tone}`}>{status.label}</span>
      </div>
      <div className="ad-text">{ad.text}</div>
      <div className="ad-meta">
        {ad.enabled && ad.nextRunAt ? (
          <span>Следующая отправка: {formatDateTime(ad.nextRunAt)}</span>
        ) : null}
        <span>Отправок: {Number(ad.sentCount) || 0}</span>
        {ad.lastRunAt ? <span>Последняя: {formatDateTime(ad.lastRunAt)}</span> : null}
        {ad.photoUrl ? <span>С фото</span> : null}
        {ad.buttonUrl ? <span>С кнопкой</span> : null}
        {ad.pin ? <span>Закрепить</span> : null}
        {Number(ad.deleteAfterMinutes) > 0 ? (
          <span>Автоудаление: {ad.deleteAfterMinutes} мин</span>
        ) : null}
        {stoppedByErrors ? <span>Остановлен после ошибок: {ad.retryCount}</span> : null}
        {ad.manualInFlight ? (
          <span className="pill pill-warn" title="Есть незавершённая ручная отправка — проверьте чат или сбросьте маркер">
            Есть незавершённая отправка
          </span>
        ) : null}
      </div>
      {ad.lastError && <div className="ad-error">Ошибка: {ad.lastError}</div>}
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={onSend} disabled={isBusy}>
          {isBusy ? '…' : 'Отправить сейчас'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onToggle} disabled={isBusy}>
          {ad.enabled !== false ? 'Пауза' : stoppedByErrors ? 'Повторить' : 'Возобновить'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit} disabled={isBusy}>
          Изменить
        </button>
        <button type="button" className="btn btn-ghost btn-danger-ghost btn-sm" onClick={onRemove} disabled={isBusy}>
          Удалить
        </button>
        {ad.manualInFlight && onForceSend && (
          <button type="button" className="btn btn-ghost btn-danger-ghost btn-sm" onClick={onForceSend} disabled={isBusy}>
            Сбросить зависшую отправку
          </button>
        )}
      </div>
    </div>
  );
}
