'use client';

import { useState } from 'react';
import { Card } from '../ui';
import { formatAgo, formatDateTime } from './shared';
import useCronStatus from './useCronStatus';

export default function CronCard({ initialCron, serverNow, appUrl }) {
  const [copiedCron, setCopiedCron] = useState(false);
  const { cronInfo, cronBusy, cronError, currentServerNow, refreshCron } = useCronStatus({
    initialCron,
    serverNow,
  });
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
            {Number(cronInfo.skipped) > 0 ? ` · пропущено дублей: ${Number(cronInfo.skipped)}` : ''}
            {Number(cronInfo.recovered) > 0 ? ` · восстановлено результатов: ${Number(cronInfo.recovered)}` : ''}
            {Number(cronInfo.recoveredTotal) > 0 ? ` · всего восстановлено: ${Number(cronInfo.recoveredTotal)}` : ''}
            {Number(cronInfo.skippedTotal) > 0 ? ` · всего пропущено дублей: ${Number(cronInfo.skippedTotal)}` : ''}
          </div>
        ) : null}
        {cronInfo?.error ? <div className="ad-error">Ошибка: {cronInfo.error}</div> : null}
        {cronInfo?.alert ? <div className="alert alert-warn">{cronInfo.alert}</div> : null}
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
