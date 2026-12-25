'use client';
import type { AsbCronHeartbeat } from '@/types/domain.ts';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';

const POLL_INTERVAL_MS = 15000;
const MAX_POLL_INTERVAL_MS = 60000;
const TICK_INTERVAL_MS = 5000;

export interface CronTimers {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
}

const defaultTimers: CronTimers = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export interface UseCronStatusInput {
  initialCron?: AsbCronHeartbeat | null;
  serverNow?: number;
  /** Инъекция таймеров/часов для детерминированных тестов. */
  timers?: Partial<CronTimers>;
}

/** Состояние cron-статуса: загрузка, polling с backoff при ошибках и тик времени. */
export default function useCronStatus({ initialCron, serverNow, timers }: UseCronStatusInput) {
  const { t } = useI18n();
  const timersRef = useRef<CronTimers>({ ...defaultTimers, ...timers });
  timersRef.current = { ...defaultTimers, ...timers };
  const [cronInfo, setCronInfo] = useState<AsbCronHeartbeat | null>(initialCron || null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronError, setCronError] = useState('');
  const [nowTick, setNowTick] = useState(() => timersRef.current.now());
  const serverOffsetRef = useRef(serverNow ? serverNow - timersRef.current.now() : 0);

  useEffect(() => {
    const tr = timersRef.current;
    if (initialCron) setCronInfo(initialCron);
    if (serverNow) serverOffsetRef.current = serverNow - tr.now();
  }, [initialCron, serverNow]);

  const refreshCron = useCallback(async () => {
    const tr = timersRef.current;
    setCronBusy(true);
    try {
      const res = await fetch('/api/admin/system/cron', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setCronInfo(data.cron || null);
        setCronError('');
        if (data.serverNow) serverOffsetRef.current = data.serverNow - tr.now();
        setNowTick(tr.now());
        return true;
      }
      setCronError(data.error || t('cron.error.http', { status: res.status }));
      return false;
    } catch {
      setCronError(t('cron.error.network'));
      return false;
    } finally {
      setCronBusy(false);
    }
  }, [t]);

  useEffect(() => {
    const tr = timersRef.current;
    let cancelled = false;
    let pollTimer: unknown = null;
    let tickTimer: unknown = null;
    let delay = POLL_INTERVAL_MS;
    const isHidden = () => typeof document !== 'undefined' && document.hidden;

    const schedulePoll = (nextDelay: number) => {
      if (cancelled || isHidden()) return;
      pollTimer = tr.setTimeout(async () => {
        pollTimer = null;
        if (cancelled || isHidden()) return;
        const ok = await refreshCron();
        if (cancelled) return;
        delay = ok ? POLL_INTERVAL_MS : Math.min(MAX_POLL_INTERVAL_MS, Math.max(POLL_INTERVAL_MS, delay * 2));
        schedulePoll(delay);
      }, nextDelay);
    };

    const startTick = () => {
      if (cancelled || tickTimer || isHidden()) return;
      tickTimer = tr.setInterval(() => setNowTick(tr.now()), TICK_INTERVAL_MS);
    };

    const stopTick = () => {
      if (!tickTimer) return;
      tr.clearInterval(tickTimer);
      tickTimer = null;
    };

    const stopPoll = () => {
      if (!pollTimer) return;
      tr.clearTimeout(pollTimer);
      pollTimer = null;
    };

    const onVisibility = () => {
      if (cancelled) return;
      if (isHidden()) {
        stopTick();
        stopPoll();
        return;
      }
      stopPoll();
      stopTick();
      startTick();
      delay = POLL_INTERVAL_MS;
      schedulePoll(0);
    };

    if (!isHidden()) {
      startTick();
      schedulePoll(POLL_INTERVAL_MS);
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      stopTick();
      stopPoll();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshCron]);

  return {
    cronInfo,
    cronBusy,
    cronError,
    currentServerNow: nowTick + serverOffsetRef.current,
    refreshCron,
  };
}
