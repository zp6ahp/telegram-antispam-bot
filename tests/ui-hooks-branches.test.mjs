import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  React, renderHook, act, waitFor, cleanup, createChecker, jsonRes, render, fireEvent, screen,
} from './ui-interactive-helpers.mjs';
import useAds from '../components/ads/useAds.js';
import useAdminChats from '../components/admin/useAdminChats.js';
import useChatActions from '../components/admin/useChatActions.js';
import useSystemActions from '../components/admin/useSystemActions.js';
import useSystemSettings from '../components/admin/useSystemSettings.js';
import useAdActions from '../components/ads/useAdActions.js';
import useCronStatus from '../components/system/useCronStatus.js';
import useAdminInit from '../components/admin/useAdminInit.js';
import { resetInitOnce } from '../components/admin/initOnce.js';
import FormattedTextEditor from '../components/ads/FormattedTextEditor.js';
import I18nProvider, { useI18n } from '../components/i18n/I18nProvider.js';
import { sanitizeSettings } from '../lib/settings.js';

afterEach(() => cleanup());

const makeChatSettings = (extra = {}) => JSON.parse(JSON.stringify(sanitizeSettings(extra)));

test('useAds: load success/errors/network, editor lifecycle and draft updates', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const origScroll = window.scrollTo;
  window.scrollTo = () => {};
  try {
    const ad = {
      id: 'ad-1',
      chatId: -1,
      name: 'Ad',
      text: 'Text',
      photoUrl: '',
      buttonText: '',
      buttonUrl: '',
      pin: false,
      disableNotification: false,
      deleteAfterMinutes: 0,
      enabled: true,
      schedule: { type: 'daily', time: '12:00', days: [], intervalHours: 24, timezone: 'UTC', runAt: 0 },
      nextRunAt: 0,
      sentCount: 0,
      lastRunAt: 0,
      lastError: '',
      createdAt: 1,
      updatedAt: 1,
    };
    let mode = 'ok';
    let fetchCount = 0;
    globalThis.fetch = async (url) => {
      fetchCount++;
      if (mode === 'ok') return jsonRes({ ok: true, ads: [ad] });
      if (mode === 'non-array') return jsonRes({ ok: true, ads: null });
      if (mode === 'api-error') return jsonRes({ ok: false, error: 'load fail' }, false, 500);
      throw new Error('network down');
    };
    const hook = renderHook(({ chatId }) => useAds(chatId), { initialProps: { chatId: -1 } });
    await waitFor(() => assert.equal(hook.result.current.ads.length, 1));
    check('useAds: loads ads', hook.result.current.ads[0].id === 'ad-1' && hook.result.current.loading === false);

    act(() => hook.result.current.openEditor(null));
    check('useAds: openEditor(null) creates empty draft', hook.result.current.draft?.id === '');
    act(() => hook.result.current.setDraftField('name', 'Renamed'));
    check('useAds: setDraftField updates draft', hook.result.current.draft?.name === 'Renamed');
    act(() => hook.result.current.closeEditor());
    check('useAds: closeEditor clears draft', hook.result.current.draft === null);
    act(() => hook.result.current.setDraftField('name', 'Ignored'));
    check('useAds: setDraftField without draft is no-op', hook.result.current.draft === null);
    act(() => hook.result.current.openEditor(ad));
    check('useAds: openEditor(ad) clones existing ad', hook.result.current.draft?.id === 'ad-1');

    mode = 'non-array';
    hook.rerender({ chatId: -2 });
    await waitFor(() => assert.equal(hook.result.current.ads.length, 0));
    check('useAds: non-array ads response normalized to []', hook.result.current.loading === false);

    mode = 'api-error';
    hook.rerender({ chatId: -3 });
    await waitFor(() => assert.equal(hook.result.current.notice?.text, 'load fail'));
    check('useAds: API error notice', hook.result.current.notice?.kind === 'error');

    mode = 'network';
    hook.rerender({ chatId: -4 });
    await waitFor(() => assert.match(hook.result.current.notice?.text || '', /Ошибка сети/));
    check('useAds: network error notice', hook.result.current.ads.length === 0);

    mode = 'ok';
    const before = fetchCount;
    hook.rerender({ chatId: 0 });
    await waitFor(() => assert.equal(hook.result.current.notice, null));
    check('useAds: empty chatId skips loading', fetchCount === before);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.scrollTo = origScroll;
  }
  assertDone();
});

test('useAdminChats: load, nested setField, language swap, errors and reset', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const toasts = [];
  const settings = makeChatSettings({ language: 'ru' });
  const chat = { info: { id: -10, title: 'Chat', active: true, type: 'supergroup', username: '' }, settings };
  let mode = 'ok';
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount++;
    if (mode === 'ok') return jsonRes({ ok: true, chat: JSON.parse(JSON.stringify(chat)) });
    if (mode === 'api-error') return jsonRes({ ok: false, error: 'chat load fail' }, false, 500);
    throw new Error('network down');
  };
  const baseProps = {
    phase: 'ready',
    activeChatId: -10,
    setActiveChatId: () => {},
    showToast: (m, k) => toasts.push([m, k]),
    loadMe: async () => {},
    sysDirty: false,
    setTab: () => {},
    setSidebarOpen: () => {},
  };
  try {
    const hook = renderHook((p) => useAdminChats(p), { initialProps: baseProps });
    await waitFor(() => assert.ok(hook.result.current.draft));
    check('useAdminChats: loads chat data and draft', hook.result.current.chatData?.info.id === -10);

    act(() => hook.result.current.setField('links.action', 'mute'));
    check('useAdminChats: nested setField updates draft', hook.result.current.draft?.links.action === 'mute');
    act(() => hook.result.current.setField('language', 'en'));
    check('useAdminChats: language setField swaps defaults', hook.result.current.draft?.language === 'en');
    act(() => hook.result.current.setField('enabled', false));
    check('useAdminChats: top-level setField works', hook.result.current.draft?.enabled === false);

    mode = 'api-error';
    hook.rerender({ ...baseProps, activeChatId: -11 });
    await waitFor(() => assert.equal(hook.result.current.chatData, null));
    check('useAdminChats: API error clears data and toasts', toasts.at(-1)?.[0] === 'chat load fail' && toasts.at(-1)?.[1] === 'error');

    mode = 'network';
    hook.rerender({ ...baseProps, activeChatId: -12 });
    await waitFor(() => assert.match(toasts.at(-1)?.[0] || '', /Ошибка сети/));
    check('useAdminChats: network error toasts', toasts.at(-1)?.[1] === 'error');

    mode = 'ok';
    hook.rerender({ ...baseProps, activeChatId: -13 });
    await waitFor(() => assert.ok(hook.result.current.chatData));
    const before = fetchCount;
    hook.rerender({ ...baseProps, phase: 'login', activeChatId: -13 });
    await waitFor(() => assert.equal(hook.result.current.chatData, null));
    check('useAdminChats: leaving ready phase resets data without fetch', hook.result.current.draft === null && fetchCount === before);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('useChatActions: early returns, tab branches and refresh/skip draft', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  const calls = { active: [], chatData: [], draft: [], tabs: [], sidebar: [], toasts: [], loadMe: 0 };
  const chatData = { info: { id: -20, title: 'C', active: true }, settings: { a: 1 } };
  const props = (over = {}) => ({
    activeChatId: -20,
    setActiveChatId: (id) => calls.active.push(id),
    chatData,
    setChatData: (v) => calls.chatData.push(typeof v === 'function' ? v(chatData) : v),
    setDraft: (v) => calls.draft.push(typeof v === 'function' ? v({ b: 2 }) : v),
    dirty: false,
    chatDirty: false,
    showToast: (m, k) => calls.toasts.push([m, k]),
    loadMe: async () => { calls.loadMe++; },
    setTab: (v) => calls.tabs.push(v),
    setSidebarOpen: (v) => calls.sidebar.push(v),
    ...over,
  });
  try {
    let hook = renderHook((p) => useChatActions(p), { initialProps: props() });
    act(() => hook.result.current.selectChat(-20));
    check('useChatActions: same chat only closes sidebar', calls.sidebar[0] === false && calls.active.length === 0);

    act(() => hook.result.current.selectChat(-21));
    const updater = calls.tabs.at(-1);
    check('useChatActions: select clears chat and preserves non-system tab', calls.active[0] === -21 && updater('rules') === 'rules' && updater('system') === 'overview');
    check('useChatActions: select resets data/draft', calls.chatData.includes(null) && calls.draft.includes(null));

    calls.active.length = 0;
    window.confirm = () => false;
    hook.rerender(props({ dirty: true }));
    act(() => hook.result.current.selectChat(-22));
    check('useChatActions: dirty cancel keeps chat', calls.active.length === 0);
    window.confirm = () => true;
    act(() => hook.result.current.selectChat(-22));
    check('useChatActions: dirty confirm switches chat', calls.active[0] === -22);

    calls.draft.length = 0;
    act(() => hook.result.current.resetChatDraft());
    check('useChatActions: resetChatDraft restores chat settings', JSON.stringify(calls.draft.at(-1)) === JSON.stringify(chatData.settings));
    hook.rerender(props({ chatData: null }));
    calls.draft.length = 0;
    act(() => hook.result.current.resetChatDraft());
    check('useChatActions: resetChatDraft without chat is no-op', calls.draft.length === 0);

    let fetchCount = 0;
    globalThis.fetch = async () => { fetchCount++; return jsonRes({ ok: true, chat: { info: chatData.info, settings: { changed: true } } }); };
    hook.rerender(props({ activeChatId: null, chatData }));
    await act(async () => { await hook.result.current.removeInactiveChat(); });
    await act(async () => { await hook.result.current.refreshChat(); });
    check('useChatActions: null activeChatId skips remove/refresh', fetchCount === 0);

    calls.loadMe = 0;
    window.confirm = () => false;
    hook.rerender(props());
    await act(async () => { await hook.result.current.removeInactiveChat(); });
    check('useChatActions: remove cancelled by confirm', fetchCount === 0 && calls.loadMe === 0);

    calls.draft.length = 0;
    hook.rerender(props({ chatDirty: true }));
    await act(async () => { await hook.result.current.refreshChat(); });
    check('useChatActions: refresh keeps dirty draft but updates chat data', calls.draft.length === 0 && calls.chatData.some((c) => c?.settings?.changed === true));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
  }
  assertDone();
});

test('useSystemActions: failures, branches, skipped save and webhook busy guard', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const toasts = [];
  const systems = [];
  const drafts = [];
  const loadedSystem = { adminIds: [], appUrlPanel: '', appUrl: 'https://sys.example' };
  let fetchImpl = async () => jsonRes({ ok: true, system: loadedSystem });
  globalThis.fetch = (...args) => fetchImpl(...args);
  const props = (over = {}) => ({
    system: null,
    sysDraft: null,
    setSystem: (v) => systems.push(typeof v === 'function' ? v(null) : v),
    setSysDraft: (v) => drafts.push(typeof v === 'function' ? v(over.sysDraft ?? null) : v),
    showToast: (m, k) => toasts.push([m, k]),
    ...over,
  });
  try {
    const hook = renderHook((p) => useSystemActions(p), { initialProps: props() });

    fetchImpl = async () => jsonRes({ ok: false, error: 'down' }, false, 500);
    let loaded = null;
    await act(async () => { loaded = await hook.result.current.loadSystem(); });
    check('useSystemActions: loadSystem error clears system', loaded === null && systems.includes(null) && drafts.includes(null));
    loaded = null;
    fetchImpl = async () => jsonRes({ ok: true, system: loadedSystem });
    await act(async () => { loaded = await hook.result.current.loadSystem(); });
    check('useSystemActions: loadSystem success stores system and draft', loaded?.appUrl === 'https://sys.example' && drafts.at(-1)?.appUrl === '');

    fetchImpl = async () => jsonRes({ ok: false }, false, 401);
    await act(async () => { await hook.result.current.refreshSystem(); });
    check('useSystemActions: refresh 401 without error uses default toast', toasts.at(-1)?.[1] === 'error' && toasts.at(-1)?.[0].length > 0);
    fetchImpl = async () => jsonRes({ ok: false, error: 'access gone' }, false, 403);
    await act(async () => { await hook.result.current.refreshSystem(); });
    check('useSystemActions: refresh 403 uses server error', toasts.at(-1)?.[0] === 'access gone');
    fetchImpl = async () => jsonRes({ ok: false }, false, 500);
    await act(async () => { await hook.result.current.refreshSystem(); });
    check('useSystemActions: refresh 500 fallback toast', toasts.at(-1)?.[1] === 'error' && toasts.at(-1)?.[0].length > 0);
    fetchImpl = async () => { throw new Error('offline'); };
    await act(async () => { await hook.result.current.refreshSystem(); });
    check('useSystemActions: refresh network toast', toasts.at(-1)?.[1] === 'error');

    fetchImpl = async () => jsonRes({ ok: true, system: { ...loadedSystem, appUrlPanel: 'https://new.example' } });
    await act(async () => { await hook.result.current.refreshSystem(); });
    check('useSystemActions: refresh with null draft builds fresh draft', drafts.at(-1) === null || typeof drafts.at(-1) === 'object');

    const skipped = await hook.result.current.saveSystem();
    check('useSystemActions: saveSystem without edits skipped', skipped.ok === true && skipped.skipped === true);

    const editedDraft = {
      botToken: '', webhookSecret: '', setupSecret: '', casApiKey: '',
      newPassword: '', newPasswordConfirm: '', adminIds: '5', appUrl: '',
    };
    hook.rerender(props({ system: loadedSystem, sysDraft: editedDraft }));

    fetchImpl = async () => jsonRes({ ok: false, error: 'save fail' }, false, 400);
    const saveError = await hook.result.current.saveSystem();
    check('useSystemActions: saveSystem API error', saveError.ok === false && saveError.error === 'save fail');
    fetchImpl = async () => { throw new Error('offline'); };
    const saveNet = await hook.result.current.saveSystem();
    check('useSystemActions: saveSystem network error', saveNet.ok === false && /Ошибка сети/.test(saveNet.error));

    fetchImpl = async () => jsonRes({ ok: true, system: { ...loadedSystem, appUrl: 'https://updated.example' }, webhookResult: { ok: true } });
    const saved = await hook.result.current.saveSystem();
    check('useSystemActions: saveSystem success', saved.ok === true && saved.data?.system.appUrl === 'https://updated.example');

    fetchImpl = async () => jsonRes({ ok: false, error: 'wh fail' }, false, 400);
    await act(async () => { await hook.result.current.applyWebhook(); });
    check('useSystemActions: applyWebhook API error toast', toasts.at(-1)?.[0] === 'wh fail');
    fetchImpl = async () => { throw new Error('offline'); };
    await act(async () => { await hook.result.current.applyWebhook(); });
    check('useSystemActions: applyWebhook network toast', toasts.at(-1)?.[1] === 'error');

    let resolveFetch = null;
    let fetchCalls = 0;
    fetchImpl = () => {
      fetchCalls++;
      return new Promise((resolve) => { resolveFetch = resolve; });
    };
    let firstCall;
    await act(async () => {
      firstCall = hook.result.current.applyWebhook();
      await Promise.resolve();
    });
    await waitFor(() => assert.equal(hook.result.current.webhookBusy, true));
    const secondCall = hook.result.current.applyWebhook();
    check('useSystemActions: applyWebhook busy guard ignores second call', fetchCalls === 1);
    await act(async () => {
      resolveFetch(jsonRes({ ok: true, system: loadedSystem }));
      await firstCall;
      await secondCall;
    });
    check('useSystemActions: applyWebhook success resets busy and toasts', hook.result.current.webhookBusy === false && toasts.at(-1)?.[1] === undefined);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('useSystemSettings: null-draft branches and reset', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const system = { adminIds: [1], appUrlPanel: 'https://p.example', appUrl: 'https://p.example' };
  globalThis.fetch = async () => jsonRes({ ok: true, system });
  try {
    const hook = renderHook(() => useSystemSettings(() => {}));
    act(() => hook.result.current.setSysField('botToken', 'x'));
    act(() => hook.result.current.generateSecret('webhookSecret'));
    act(() => hook.result.current.resetSystem());
    check('useSystemSettings: null draft branches are safe', hook.result.current.sysDraft === null && hook.result.current.system === null);
    await act(async () => { await hook.result.current.loadSystem(); });
    check('useSystemSettings: loaded draft', hook.result.current.sysDraft?.adminIds === '1');
    act(() => hook.result.current.setSysField('botToken', 'abc'));
    act(() => hook.result.current.resetSystem());
    check('useSystemSettings: resetSystem restores draft', hook.result.current.sysDraft?.botToken === '');
    act(() => hook.result.current.clearSystem());
    check('useSystemSettings: clearSystem resets state', hook.result.current.system === null && hook.result.current.sysDraft === null);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('useAdActions: null draft and busy guards', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  window.confirm = () => true;
  try {
    const notices = [];
    const hook = renderHook(({ draft, setDraft }) => useAdActions({
      chatId: -30,
      draft,
      setDraft,
      setNotice: (v) => notices.push(v),
      load: async () => {},
    }), { initialProps: { draft: null, setDraft: () => {} } });
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: save without draft is no-op', notices.length === 0);

    const draft = {
      id: 'a1', name: 'Ad', text: 'Text', photoUrl: '', buttonText: '', buttonUrl: '',
      pin: false, disableNotification: false, deleteAfterMinutes: 0, enabled: true,
      schedType: 'daily', schedTime: '12:00', schedDays: [1], schedInterval: 24,
      schedRunAtLocal: '', timezone: 'UTC',
    };
    hook.rerender({ draft, setDraft: () => {} });
    let resolveFetch = null;
    let calls = 0;
    globalThis.fetch = () => { calls++; return new Promise((resolve) => { resolveFetch = resolve; }); };
    let first;
    await act(async () => { first = hook.result.current.toggleEnabled({ id: 'a1', name: 'Ad' }); });
    await waitFor(() => assert.equal(hook.result.current.busyId, 'a1'));
    await act(async () => {
      await hook.result.current.toggleEnabled({ id: 'a1', name: 'Ad' });
      await hook.result.current.sendNow({ id: 'a1', name: 'Ad' });
      await hook.result.current.remove({ id: 'a1', name: 'Ad' });
    });
    check('useAdActions: busy guard blocks concurrent actions', calls === 1);
    await act(async () => { resolveFetch(jsonRes({ ok: true })); await first; });
    check('useAdActions: busy cleared after completion', hook.result.current.busyId === '');
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
  }
  assertDone();
});

test('useCronStatus: injected timers, polling backoff, visibility and errors', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const proto = Object.getPrototypeOf(document);
  const hiddenDesc = Object.getOwnPropertyDescriptor(proto, 'hidden');
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });

  const nowRef = { value: 1000 };
  let nextId = 1;
  const timeouts = [];
  const intervals = [];
  const timers = {
    now: () => nowRef.value,
    setTimeout: (fn, ms) => {
      const rec = { id: nextId++, fn, ms, cleared: false, fired: false };
      timeouts.push(rec);
      return rec.id;
    },
    clearTimeout: (id) => { const rec = timeouts.find((x) => x.id === id); if (rec) rec.cleared = true; },
    setInterval: (fn, ms) => {
      const rec = { id: nextId++, fn, ms, cleared: false };
      intervals.push(rec);
      return rec.id;
    },
    clearInterval: (id) => { const rec = intervals.find((x) => x.id === id); if (rec) rec.cleared = true; },
  };
  const activeTimeouts = () => timeouts.filter((x) => !x.cleared && !x.fired);
  const activeIntervals = () => intervals.filter((x) => !x.cleared);
  let fetchMode = 'success';
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount++;
    if (fetchMode === 'success') {
      return jsonRes({ ok: true, cron: { at: nowRef.value, ok: true, runs: 3, sent: 2, failed: 0, deleted: 1 }, serverNow: 5000 });
    }
    if (fetchMode === 'http-error') return jsonRes({ ok: false, error: 'cron fail' }, false, 500);
    if (fetchMode === 'http-no-error') return jsonRes({ ok: false }, false, 500);
    throw new Error('network down');
  };
  const initialCron = { at: 900, ok: true, runs: 1, sent: 1, failed: 0, skipped: 0, recovered: 0, recoveredTotal: 0, skippedTotal: 0, consecutiveSkipped: 0, alert: '', deleted: 0, locked: false, error: '' };
  try {
    const hook = renderHook(() => useCronStatus({ initialCron, serverNow: 4000, timers }));
    check('useCronStatus: starts tick and poll timers', activeIntervals().length === 1 && activeIntervals()[0].ms === 5000 && activeTimeouts().length === 1 && activeTimeouts()[0].ms === 15000);
    check('useCronStatus: initial cron and server offset applied', hook.result.current.cronInfo?.runs === 1 && hook.result.current.currentServerNow >= 4000, JSON.stringify({ runs: hook.result.current.cronInfo?.runs, now: hook.result.current.currentServerNow }));

    const firstPoll = activeTimeouts()[0];
    firstPoll.fired = true;
    await act(async () => { await firstPoll.fn(); });
    check('useCronStatus: poll success updates cronInfo and schedules next poll', hook.result.current.cronInfo?.runs === 3 && hook.result.current.cronError === '' && activeTimeouts().at(-1).ms === 15000);

    fetchMode = 'network';
    let poll = activeTimeouts().at(-1);
    poll.fired = true;
    await act(async () => { await poll.fn(); });
    check('useCronStatus: network failure sets error and backs off', /Ошибка сети/.test(hook.result.current.cronError) && activeTimeouts().at(-1).ms === 30000);
    poll = activeTimeouts().at(-1);
    poll.fired = true;
    await act(async () => { await poll.fn(); });
    check('useCronStatus: second failure backs off to max 60s', activeTimeouts().at(-1).ms === 60000);
    poll = activeTimeouts().at(-1);
    poll.fired = true;
    await act(async () => { await poll.fn(); });
    check('useCronStatus: backoff stays capped', activeTimeouts().at(-1).ms === 60000);

    fetchMode = 'success';
    poll = activeTimeouts().at(-1);
    poll.fired = true;
    await act(async () => { await poll.fn(); });
    check('useCronStatus: success resets backoff delay', activeTimeouts().at(-1).ms === 15000);

    fetchMode = 'http-error';
    await act(async () => { await hook.result.current.refreshCron(); });
    check('useCronStatus: HTTP error message shown', hook.result.current.cronError === 'cron fail');
    fetchMode = 'http-no-error';
    await act(async () => { await hook.result.current.refreshCron(); });
    check('useCronStatus: HTTP error fallback localized', hook.result.current.cronError.length > 0 && hook.result.current.cronError !== 'cron fail');

    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    check('useCronStatus: hidden tab stops interval and poll', activeIntervals().length === 0 && activeTimeouts().length === 0);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    check('useCronStatus: visible tab restarts tick and immediate poll', activeIntervals().length === 1 && activeTimeouts().at(-1).ms === 0);
    const beforeUnmount = fetchCount;
    cleanup();
    check('useCronStatus: unmount clears timers', activeIntervals().length === 0 && activeTimeouts().length === 0 && fetchCount === beforeUnmount);

    // Монтирование в скрытой вкладке без initialCron/serverNow: таймеры не запускаются до visibilitychange.
    hidden = true;
    const intervalsBefore = intervals.length;
    const timeoutsBefore = timeouts.length;
    const hookHidden = renderHook(() => useCronStatus({ timers }));
    check('useCronStatus: hidden mount defers timers', intervals.length === intervalsBefore && timeouts.length === timeoutsBefore && hookHidden.result.current.cronInfo === null);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    check('useCronStatus: visibility restores timers from hidden mount', activeIntervals().length === 1 && activeTimeouts().at(-1).ms === 0);
    const stalePoll = activeTimeouts().at(-1);
    cleanup();
    stalePoll.fired = true;
    await stalePoll.fn();
    check('useCronStatus: poll callback after unmount is ignored', activeTimeouts().length === 0);
  } finally {
    globalThis.fetch = origFetch;
    if (hiddenDesc) Object.defineProperty(proto, 'hidden', hiddenDesc);
    else delete document.hidden;
  }
  assertDone();
});

test('useAdminInit: existing notice deduplicated; I18nProvider storage failures', async () => {
  const { check, assertDone } = createChecker();
  const origFetch = globalThis.fetch;
  const hadTelegram = Object.prototype.hasOwnProperty.call(window, 'Telegram');
  const origTelegram = window.Telegram;
  const origUrl = window.location.href;
  try {
    resetInitOnce();
    window.history.replaceState({}, '', '/admin?chat=-777');
    window.Telegram = { WebApp: { initData: 'q=1', ready: () => {}, expand: () => {} } };
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'bad init' }, false, 401);
    let loadCalled = false;
    const noticeSets = [];
    const phases = [];
    renderHook((p) => useAdminInit(p), {
      initialProps: {
        loadMe: async () => { loadCalled = true; },
        setNotices: (fn) => noticeSets.push(fn(['bad init'])),
        setPhase: (v) => phases.push(v),
      },
    });
    await waitFor(() => assert.ok(loadCalled));
    check('useAdminInit: existing auth notice is not duplicated', noticeSets.length === 1 && noticeSets[0].length === 1 && phases.length === 0, JSON.stringify({ noticeSets, phases }));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    if (hadTelegram) window.Telegram = origTelegram;
    else delete window.Telegram;
    window.history.replaceState({}, '', origUrl);
    resetInitOnce();
  }

  const lsGet = Object.getOwnPropertyDescriptor(window.Storage.prototype, 'getItem');
  const lsSet = Object.getOwnPropertyDescriptor(window.Storage.prototype, 'setItem');
  const docProto = Object.getPrototypeOf(document);
  const cookieDesc = Object.getOwnPropertyDescriptor(docProto, 'cookie');
  try {
    Object.defineProperty(window.Storage.prototype, 'getItem', { configurable: true, value() { throw new Error('storage denied'); } });
    Object.defineProperty(window.Storage.prototype, 'setItem', { configurable: true, value() { throw new Error('storage denied'); } });
    if (cookieDesc) {
      Object.defineProperty(docProto, 'cookie', {
        configurable: true,
        get() { throw new Error('cookie denied'); },
        set() { throw new Error('cookie denied'); },
      });
    }
    function Probe() {
      const { locale, setLocale } = useI18n();
      return React.createElement('div', null,
        React.createElement('span', { 'data-testid': 'loc' }, locale),
        React.createElement('button', { type: 'button', onClick: () => setLocale('es') }, 'set')
      );
    }
    render(React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(Probe)));
    fireEvent.click(screen.getByRole('button', { name: 'set' }));
    await act(async () => {});
    check('I18nProvider: storage/cookie failures are swallowed, locale still switches', screen.getByTestId('loc').textContent === 'es');
    cleanup();
    const defaultCtx = renderHook(() => useI18n());
    act(() => defaultCtx.result.current.setLocale('ru'));
    check('useI18n: default context is safe no-op and translates', defaultCtx.result.current.setLocale !== undefined && defaultCtx.result.current.t('common.save').length > 0);
    cleanup();
  } finally {
    if (lsGet) Object.defineProperty(window.Storage.prototype, 'getItem', lsGet);
    if (lsSet) Object.defineProperty(window.Storage.prototype, 'setItem', lsSet);
    if (cookieDesc) Object.defineProperty(docProto, 'cookie', cookieDesc);
  }
  assertDone();
});

test('FormattedTextEditor: unmounted RAF callback and setSelectionRange failure', async () => {
  const { check, assertDone } = createChecker();
  const origRAF = globalThis.requestAnimationFrame;
  try {
    let rafCallback = null;
    globalThis.requestAnimationFrame = (cb) => { rafCallback = cb; return 1; };
    let changed = null;
    const view = render(React.createElement(FormattedTextEditor, { value: 'abc', onChange: (v) => { changed = v; } }));
    const ta = view.container.querySelector('textarea');
    ta.setSelectionRange(0, 3);
    fireEvent.click(screen.getByRole('button', { name: /Жирный/ }));
    check('FormattedTextEditor: click schedules selection restore', changed === '<b>abc</b>' && typeof rafCallback === 'function');
    cleanup();
    rafCallback?.();
    check('FormattedTextEditor: unmounted RAF callback is safe', true);

    globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
    let changed2 = null;
    const view2 = render(React.createElement(FormattedTextEditor, { value: 'xyz', onChange: (v) => { changed2 = v; } }));
    const ta2 = view2.container.querySelector('textarea');
    ta2.setSelectionRange(0, 3);
    ta2.setSelectionRange = () => { throw new Error('selection denied'); };
    fireEvent.click(screen.getByRole('button', { name: /Жирный/ }));
    check('FormattedTextEditor: setSelectionRange failure is ignored', changed2 === '<b>xyz</b>');
    cleanup();

    globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
    let changed3 = null;
    const view3 = render(React.createElement(FormattedTextEditor, { value: 'abc', onChange: (v) => { changed3 = v; } }));
    const ta3 = view3.container.querySelector('textarea');
    Object.defineProperty(ta3, 'selectionStart', { configurable: true, value: undefined });
    Object.defineProperty(ta3, 'selectionEnd', { configurable: true, value: undefined });
    fireEvent.click(screen.getByRole('button', { name: /Жирный/ }));
    check('FormattedTextEditor: missing selection range falls back to 0', typeof changed3 === 'string' && changed3.startsWith('<b>'), String(changed3));
    const bold4 = screen.getByRole('button', { name: /Жирный/ });
    const link4 = screen.getByRole('button', { name: /Вставить ссылку/ });
    const ta4 = view3.container.querySelector('textarea');
    cleanup();
    const reactProps = (el) => {
      const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
      return key ? el[key] : null;
    };
    reactProps(ta4)?.onSelect?.();
    reactProps(bold4)?.onClick?.();
    reactProps(link4)?.onClick?.();
    check('FormattedTextEditor: detached handlers with null ref are safe', true);

    globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
    const view5 = render(React.createElement(FormattedTextEditor, { value: '<b>hello</b>', onChange: () => {} }));
    const ta5 = view5.container.querySelector('textarea');
    ta5.setSelectionRange(0, 12);
    fireEvent.select(ta5);
    const bold5 = screen.getByRole('button', { name: /Жирный/ });
    check('FormattedTextEditor: active format state reflected in toolbar', bold5.className.includes('active') && bold5.getAttribute('aria-pressed') === 'true');
    cleanup();

    const linkValue = '<a href="https://x">site</a>';
    const view6 = render(React.createElement(FormattedTextEditor, { value: linkValue, onChange: () => {} }));
    const ta6 = view6.container.querySelector('textarea');
    const linkStart = linkValue.indexOf('site');
    ta6.setSelectionRange(linkStart, linkStart + 4);
    fireEvent.select(ta6);
    const link6 = screen.getByRole('button', { name: /Вставить ссылку/ });
    check('FormattedTextEditor: active link state reflected in toolbar', link6.className.includes('active') && link6.getAttribute('aria-pressed') === 'true');
  } finally {
    globalThis.requestAnimationFrame = origRAF;
  }
  assertDone();
});
