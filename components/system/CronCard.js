'use client';

import { useEffect, useRef, useState } from 'react';
import { Card } from '../ui';
import { formatAgo, formatDateTime } from './shared';

export default function CronCard({ initialCron, serverNow, appUrl }) {
  const [copiedCron, setCopiedCron] = useState(false);
  const [cronInfo, setCronInfo] = useState(initialCron || null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronError, setCronError] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());
  const serverOffsetRef = useRef(0);

  useEffect(() => {
    if (initialCron) setCronInfo(initialCron);
    if (serverNow) serverOffsetRef.current = serverNow - Date.now();
  }, [initialCron, serverNow]);

  const refreshCron = async () => {
    setCronBusy(true);
    try {
      const res = await fetch('/api/admin/system/cron', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setCronInfo(data.cron || null);
        setCronError('');
        if (data.serverNow) serverOffsetRef.current = data.serverNow - Date.now();
        setNowTick(Date.now());
      } else {
        setCronError(data.error || `Не удалось обновить статус cron (HTTP ${res.status}).`);
      }
    } catch {
      setCronError('Ошибка сети при обновлении статуса cron.');
    } finally {
      setCronBusy(false);
    }
  };

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 5000);
    const poll = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshCron();
    }, 15000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentServerNow = nowTick + serverOffsetRef.current;
  const cronElapsed = cronInfo?.at ? Math.max(0, currentServerNow - cronInfo.at) : null;
  const cronStale = cronElapsed !== null && cronElapsed > 150000;
  const cronTone = !cronInfo?.at ? 'warn' : cronInfo.ok === false || cronStale ? 'danger' : 'ok';
  const cronLabel = !cronInfo?.at
    ? 'Крон ещё не запускался'
    : cronStale
      ? 'Крон не отвечает'
      : cronInfo.ok === false
        ? 'Ошибка последнего запуска'
        : 'Крон работает';

  const baseUrl = (
    appUrl || (typeof window !== 'undefined' ? window.location.origin : '')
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
    <Card
      title="⏰ Cron"
      subtitle="Автозапуск рекламных постов по расписанию и их автоудаления через внешний cron (cron-job.org). Без него расписание не отправляется, а кнопка «Отправить сейчас» в разделе «Реклама» работает всегда."
      actions={
        <button type="button" className="btn btn-ghost btn-sm" onClick={refreshCron} disabled={cronBusy}>
          {cronBusy ? 'Обновление…' : '↻ Обновить'}
        </button>
      }
    >
      <div className="cron-status">
        <div className="status-line">
          <span className={`pill pill-${cronTone}`}>{cronLabel}</span>
          {cronInfo?.at ? (
            <span className="status-note">
              Последний отстук: <b>{formatDateTime(cronInfo.at)}</b> ·{' '}
              <b>{formatAgo(cronElapsed)}</b>
            </span>
          ) : (
            <span className="status-note">
              После первого запуска задания в cron-job.org здесь появится время последнего отстука.
            </span>
          )}
        </div>
        {cronInfo?.at ? (
          <div className="field-hint">
            Запусков: {Number(cronInfo.runs) || 0} · отправлено постов:{' '}
            {Number(cronInfo.sent) || 0} · ошибок: {Number(cronInfo.failed) || 0} · удалено по
            автоудалению: {Number(cronInfo.deleted) || 0}
            {cronInfo.locked ? ' · один запуск пересекался с другим (пропущен)' : ''}
          </div>
        ) : null}
        {cronInfo?.error ? <div className="ad-error">Ошибка: {cronInfo.error}</div> : null}
        {cronError ? <div className="alert alert-warn">{cronError}</div> : null}
        {cronStale ? (
          <div className="alert alert-warn">
            Крон не отстучался дольше 2,5 минут. Проверьте, что задание в cron-job.org включено,
            интервал — 1 минута, а секрет в URL совпадает с сохранённым в панели.
          </div>
        ) : null}
      </div>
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
  );
}
