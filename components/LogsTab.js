'use client';

import { Card } from './ui';
import { FILTER_LABELS, LOG_LABELS } from '@/lib/labels';

const TONES = {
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

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function LogsTab({ logs, onRefresh, loading }) {
  const list = Array.isArray(logs) ? logs : [];
  return (
    <div className="stack">
      <Card
        title="📜 Журнал действий"
        subtitle="Последние 100 событий: срабатывания фильтров, наказания, капча и жалобы."
        actions={
          <button className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={loading}>
            {loading ? 'Обновление…' : '↻ Обновить'}
          </button>
        }
      >
        {!list.length ? (
          <div className="empty">
            Событий пока нет. Как только фильтры сработают или придут жалобы — они появятся здесь.
          </div>
        ) : (
          <div className="log-list">
            {list.map((l, i) => (
              <div className="log-row" key={`${l.t}-${i}`}>
                <span className={`pill pill-${TONES[l.type] || 'muted'}`}>
                  {LOG_LABELS[l.type] || l.type || 'Событие'}
                </span>
                <div className="log-main">
                  <div className="log-top">
                    <span className="log-user">
                      {l.userName ? l.userName : 'Система'}
                      {l.userId ? ` · ID ${l.userId}` : ''}
                    </span>
                    <span className="log-time">{formatTime(l.t)}</span>
                  </div>
                  {l.reason && <div className="log-reason">{l.reason}</div>}
                  {l.snippet && <div className="log-snippet">«{l.snippet}»</div>}
                  <div className="log-meta">
                    {l.filter && FILTER_LABELS[l.filter] && <span>Фильтр: {FILTER_LABELS[l.filter]}</span>}
                    {l.minutes ? <span>Мут: {l.minutes} мин</span> : null}
                    {l.count ? (
                      <span>
                        Предупреждения: {l.count}/{l.max}
                      </span>
                    ) : null}
                    {l.by && <span>Модератор: {l.by}</span>}
                    {l.error && <span className="log-error">Ошибка: {l.error}</span>}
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
