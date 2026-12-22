'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 15000;
const MAX_POLL_INTERVAL_MS = 60000;
const TICK_INTERVAL_MS = 5000;

/** Состояние cron-статуса: загрузка, polling с backoff при ошибках и тик времени. */
export default function useCronStatus({ initialCron, serverNow }) {
  const [cronInfo, setCronInfo] = useState(initialCron || null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronError, setCronError] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());
  const serverOffsetRef = useRef(0);

  useEffect(() => {
    if (initialCron) setCronInfo(initialCron);
    if (serverNow) serverOffsetRef.current = serverNow - Date.now();
  }, [initialCron, serverNow]);

  const refreshCron = useCallback(async () => {
    setCronBusy(true);
    try {
      const res = await fetch('/api/admin/system/cron', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setCronInfo(data.cron || null);
        setCronError('');
        if (data.serverNow) serverOffsetRef.current = data.serverNow - Date.now();
        setNowTick(Date.now());
        return true;
      }
      setCronError(data.error || `Не удалось обновить статус cron (HTTP ${res.status}).`);
      return false;
    } catch {
      setCronError('Ошибка сети при обновлении статуса cron.');
      return false;
    } finally {
      setCronBusy(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer = null;
    let tickTimer = null;
    let delay = POLL_INTERVAL_MS;
    const isHidden = () => typeof document !== 'undefined' && document.hidden;

    const schedulePoll = (nextDelay) => {
      if (cancelled || isHidden()) return;
      pollTimer = setTimeout(async () => {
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
      tickTimer = setInterval(() => setNowTick(Date.now()), TICK_INTERVAL_MS);
    };

    const stopTick = () => {
      if (!tickTimer) return;
      clearInterval(tickTimer);
      tickTimer = null;
    };

    const stopPoll = () => {
      if (!pollTimer) return;
      clearTimeout(pollTimer);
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
