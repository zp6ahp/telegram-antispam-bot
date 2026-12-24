import test, { afterEach } from 'node:test';
import {
  cleanup, act, renderHook, createChecker, jsonRes,
} from './ui-interactive-helpers.mjs';
import useAdminNavigation from '../components/admin/useAdminNavigation.js';
import useAdminSave from '../components/admin/useAdminSave.js';
import useChatActions from '../components/admin/useChatActions.js';
import useSystemSettings from '../components/admin/useSystemSettings.js';
import useAdminActions from '../components/admin/useAdminActions.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('useAdminNavigation: groups, tabs and handlers', async () => {
    // --- useAdminNavigation ---
    const navCalls = [];
    const nav = renderHook((props) => useAdminNavigation(props), {
      initialProps: { tab: 'overview', user: { global: false } },
    });
    check('useAdminNavigation: overview hides global groups', nav.result.current.visibleGroups.length === 2 && nav.result.current.activeGroup === null);
    act(() => nav.result.current.openGroup('ads', (t) => navCalls.push(t)));
    check('useAdminNavigation: hidden group ignored', navCalls.length === 0);
    act(() => nav.result.current.openGroup('main', (t) => navCalls.push(t)));
    act(() => nav.result.current.openGroup('nope', (t) => navCalls.push(t)));
    check('useAdminNavigation: opens first visible tab of group', navCalls.join(',') === 'rules', JSON.stringify(navCalls));
    nav.rerender({ tab: 'rules', user: { global: false } });
    check('useAdminNavigation: active group/tabs resolved', nav.result.current.activeGroup === 'main' && nav.result.current.groupTabs.length === 2);
    act(() => nav.result.current.openGroup('main', (t) => navCalls.push(t)));
    check('useAdminNavigation: active group click is no-op', navCalls.length === 1);
    act(() => nav.result.current.openGroup('antispam', (t) => navCalls.push(t)));
    check('useAdminNavigation: switches to other group', navCalls[navCalls.length - 1] === 'text');
    nav.rerender({ tab: 'bad-tab', user: { global: true } });
    check('useAdminNavigation: unknown tab falls back to overview', nav.result.current.activeTab === 'overview' && nav.result.current.visibleGroups.length === 3);
    act(() => nav.result.current.openGroup('ads', (t) => navCalls.push(t)));
    check('useAdminNavigation: global group opens ads', navCalls[navCalls.length - 1] === 'ads');
    cleanup();
  assertDone();
});

test('useAdminSave: validation, system/chat save and toasts', async () => {
  const origFetch = globalThis.fetch;
  try {
    // --- useAdminSave ---
    const mkSave = (overrides = {}) => {
      const calls = { toasts: [], tabs: [], drafts: [], chatDatas: [] };
      const props = {
        sysDirty: false,
        sysDraft: null,
        saveSystem: async () => ({ ok: true, skipped: true }),
        chatDirty: false,
        draft: null,
        activeChatId: null,
        setDraft: (v) => calls.drafts.push(v),
        setChatData: (fn) => calls.chatDatas.push(typeof fn === 'function' ? fn({ settings: { old: true } }) : fn),
        showToast: (m, k) => calls.toasts.push([m, k || 'ok']),
        setTab: (t) => calls.tabs.push(t),
        ...overrides,
      };
      const hook = renderHook((p) => useAdminSave(p), { initialProps: props });
      return { hook, calls };
    };
    let saveCalls = 0;
    let s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: '123', newPasswordConfirm: '123', adminIds: '', appUrl: '' },
      saveSystem: async () => { saveCalls++; return { ok: true, skipped: true }; },
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: short password rejected', saveCalls === 0 && /не короче 8/.test(s.calls.toasts[0][0]) && s.calls.tabs[0] === 'system', JSON.stringify(s.calls));
    cleanup();

    s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: 'password1', newPasswordConfirm: 'password2', adminIds: '', appUrl: '' },
      saveSystem: async () => { saveCalls++; return { ok: true, skipped: true }; },
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: password mismatch rejected', saveCalls === 0 && /не совпадают/.test(s.calls.toasts[0][0]), JSON.stringify(s.calls));
    cleanup();

    s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: '', newPasswordConfirm: '', adminIds: '', appUrl: '' },
      saveSystem: async () => ({ ok: false, error: 'save fail' }),
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: system save error shown', s.calls.toasts[0][0] === 'save fail' && s.calls.toasts[0][1] === 'error' && s.calls.tabs[0] === 'system');
    cleanup();

    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === '/api/admin/chats/-1' && init.method === 'PUT') {
        const body = JSON.parse(init.body);
        return jsonRes({ ok: true, settings: body.settings });
      }
      throw new Error('unexpected fetch ' + url);
    };
    s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: '', newPasswordConfirm: '', adminIds: '', appUrl: '' },
      saveSystem: async () => ({ ok: true, data: { webhookResult: { ok: true } } }),
      chatDirty: true,
      draft: { enabled: false },
      activeChatId: -1,
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: saves system + chat, webhook applied toast', s.calls.drafts.length === 1 && s.calls.chatDatas.length === 1 && /вебхук применён/.test(s.calls.toasts[0][0]), JSON.stringify(s.calls));
    cleanup();

    s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: '', newPasswordConfirm: '', adminIds: '', appUrl: '' },
      saveSystem: async () => ({ ok: true, data: { webhookResult: { skipped: false, message: 'bad webhook' } } }),
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: webhook warning toast', s.calls.toasts[0][1] === 'error' && /bad webhook/.test(s.calls.toasts[0][0]), JSON.stringify(s.calls));
    cleanup();

    s = mkSave({
      sysDirty: true,
      sysDraft: { newPassword: '', newPasswordConfirm: '', adminIds: '', appUrl: '' },
      saveSystem: async () => ({ ok: true, data: {} }),
    });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: system saved without webhook toast', s.calls.toasts[0][0] === 'Настройки бота сохранены');
    cleanup();

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'chat save fail' }, false, 400);
    s = mkSave({ chatDirty: true, draft: { enabled: true }, activeChatId: -1 });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: chat save error toast', s.calls.toasts[0][0] === 'chat save fail' && s.calls.toasts[0][1] === 'error');
    cleanup();

    globalThis.fetch = async () => { throw new Error('network'); };
    s = mkSave({ chatDirty: true, draft: { enabled: true }, activeChatId: -1 });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: network error toast', /Ошибка сети/.test(s.calls.toasts[0][0]));
    cleanup();

    globalThis.fetch = async () => jsonRes({ ok: true, settings: { enabled: true } });
    s = mkSave({ chatDirty: true, draft: { enabled: true }, activeChatId: -1 });
    await act(async () => { await s.hook.result.current.save(); });
    check('useAdminSave: chat-only save toast', s.calls.toasts[0][0] === 'Настройки сохранены' && s.calls.drafts.length === 1);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('useChatActions: select, refresh and remove inactive chat', async () => {
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  try {
    // --- useChatActions ---
    const cc = { active: [], chatData: [], drafts: [], toasts: [], loadMe: 0, tabs: [], sidebar: [] };
    const chatActionProps = (overrides = {}) => ({
      activeChatId: -1,
      setActiveChatId: (id) => cc.active.push(id),
      chatData: { info: { id: -1, title: 'Chat' }, settings: { a: 1 } },
      setChatData: (v) => cc.chatData.push(v),
      setDraft: (v) => cc.drafts.push(v),
      dirty: false,
      chatDirty: false,
      showToast: (m, k) => cc.toasts.push([m, k]),
      loadMe: async () => { cc.loadMe++; },
      setTab: (fn) => cc.tabs.push(typeof fn === 'function' ? fn('system') : fn),
      setSidebarOpen: (v) => cc.sidebar.push(v),
      ...overrides,
    });
    let chatHook = renderHook((p) => useChatActions(p), { initialProps: chatActionProps({ dirty: true }) });
    act(() => chatHook.result.current.selectChat(-1));
    check('useChatActions: same chat selection closes sidebar only', cc.sidebar[0] === false && cc.active.length === 0);
    window.confirm = () => false;
    act(() => chatHook.result.current.selectChat(-2));
    check('useChatActions: dirty cancel keeps chat', cc.active.length === 0);
    window.confirm = () => true;
    act(() => chatHook.result.current.selectChat(-2));
    check('useChatActions: dirty confirm switches chat', cc.active[0] === -2 && cc.tabs[0] === 'overview' && cc.chatData[0] === null && cc.drafts[0] === null);
    act(() => chatHook.result.current.resetChatDraft());
    check('useChatActions: resetChatDraft restores settings', cc.drafts[cc.drafts.length - 1]?.a === 1);
    cleanup();

    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === '/api/admin/chats/-1' && (init.method || 'GET') === 'GET') {
        return jsonRes({ ok: true, chat: { info: { id: -1 }, settings: { b: 2 } } });
      }
      if (String(url) === '/api/admin/chats/-1' && init.method === 'DELETE') return jsonRes({ ok: true });
      throw new Error('unexpected fetch ' + url);
    };
    chatHook = renderHook((p) => useChatActions(p), { initialProps: chatActionProps() });
    await act(async () => { await chatHook.result.current.refreshChat(); });
    check('useChatActions: refreshChat updates data/draft', cc.chatData.some((c) => c?.settings?.b === 2) && cc.drafts.includes(undefined) === false && cc.drafts.some((d) => d?.b === 2));
    window.confirm = () => true;
    await act(async () => { await chatHook.result.current.removeInactiveChat(); });
    check('useChatActions: removeInactiveChat success reloads', cc.loadMe === 1 && cc.toasts.some((t) => /удалён/.test(t[0])) && cc.active.includes(null));
    cleanup();

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'refresh fail' }, false, 500);
    chatHook = renderHook((p) => useChatActions(p), { initialProps: chatActionProps() });
    await act(async () => { await chatHook.result.current.refreshChat(); });
    check('useChatActions: refreshChat error toast', cc.toasts.some((t) => t[0] === 'refresh fail'));
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await chatHook.result.current.refreshChat(); });
    check('useChatActions: refreshChat network toast', cc.toasts.some((t) => /Ошибка сети/.test(t[0])));
    cleanup();

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'delete fail' }, false, 400);
    chatHook = renderHook((p) => useChatActions(p), { initialProps: chatActionProps() });
    window.confirm = () => true;
    await act(async () => { await chatHook.result.current.removeInactiveChat(); });
    check('useChatActions: remove error toast', cc.toasts.some((t) => t[0] === 'delete fail'));
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await chatHook.result.current.removeInactiveChat(); });
    check('useChatActions: remove network toast', cc.toasts.some((t) => /Ошибка сети при удалении/.test(t[0])));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
  }
  assertDone();
});

test('useSystemSettings: load, edit, save, refresh and webhook', async () => {
  const origFetch = globalThis.fetch;
  try {
    // --- useSystemSettings ---
    const toasts = [];
    const sysSystem = (extra = {}) => ({
      adminIds: [1],
      appUrlPanel: 'https://a.example',
      bot: { botTokenSet: true },
      ...extra,
    });
    let sysFetch = async () => jsonRes({ ok: true, system: sysSystem() });
    globalThis.fetch = (...args) => sysFetch(...args);
    const sys = renderHook(() => useSystemSettings((m, k) => toasts.push([m, k])));
    await act(async () => { await sys.result.current.loadSystem(); });
    check('useSystemSettings: loadSystem sets system and draft', sys.result.current.system?.appUrlPanel === 'https://a.example' && sys.result.current.sysDraft?.adminIds === '1' && sys.result.current.sysDirty === false);
    act(() => sys.result.current.setSysField('botToken', ' 123:abc '));
    act(() => sys.result.current.generateSecret('webhookSecret'));
    check('useSystemSettings: field edit and secret generation', sys.result.current.sysDraft.botToken === ' 123:abc ' && /^[0-9a-f]{48}$/.test(sys.result.current.sysDraft.webhookSecret) && sys.result.current.sysDirty === true);
    sysFetch = async () => jsonRes({ ok: true, system: sysSystem({ appUrlPanel: 'https://b.example' }) });
    await act(async () => { await sys.result.current.refreshSystem(); });
    check('useSystemSettings: refresh keeps edited draft', sys.result.current.system?.appUrlPanel === 'https://b.example' && sys.result.current.sysDraft.botToken === ' 123:abc ');
    act(() => sys.result.current.resetSystem());
    check('useSystemSettings: resetSystem restores draft', sys.result.current.sysDraft.botToken === '' && sys.result.current.sysDirty === false);
    let putPayload = null;
    sysFetch = async (url, init = {}) => {
      if (init.method === 'PUT') {
        putPayload = JSON.parse(init.body);
        return jsonRes({ ok: true, system: sysSystem({ appUrlPanel: putPayload.appUrl, adminIds: [5] }) });
      }
      return jsonRes({ ok: true, system: sysSystem() });
    };
    act(() => {
      sys.result.current.setSysField('botToken', ' 123:newtoken ');
      sys.result.current.setSysField('webhookSecret', ' secret_12345678 ');
      sys.result.current.setSysField('setupSecret', ' setup_12345678 ');
      sys.result.current.setSysField('casApiKey', ' cas_key ');
      sys.result.current.setSysField('newPassword', 'password123');
      sys.result.current.setSysField('adminIds', '5');
      sys.result.current.setSysField('appUrl', 'https://new.example');
    });
    let saveRes;
    await act(async () => { saveRes = await sys.result.current.saveSystem(); });
    check('useSystemSettings: saveSystem sends trimmed payload and updates state', saveRes?.ok === true && putPayload?.botToken === '123:newtoken' && putPayload?.webhookSecret === 'secret_12345678' && putPayload?.setupSecret === 'setup_12345678' && putPayload?.casApiKey === 'cas_key' && putPayload?.newPassword === 'password123' && putPayload?.adminIds === '5' && putPayload?.appUrl === 'https://new.example' && sys.result.current.sysDraft.botToken === '', JSON.stringify({ saveRes, putPayload }));

    sysFetch = async () => jsonRes({ ok: false, error: 'put fail' }, false, 400);
    act(() => sys.result.current.setSysField('botToken', 'tok'));
    await act(async () => { saveRes = await sys.result.current.saveSystem(); });
    check('useSystemSettings: saveSystem error', saveRes?.ok === false && saveRes?.error === 'put fail');
    sysFetch = async () => { throw new Error('network'); };
    await act(async () => { saveRes = await sys.result.current.saveSystem(); });
    check('useSystemSettings: saveSystem network error', saveRes?.ok === false && /Ошибка сети/.test(saveRes?.error || ''));

    sysFetch = async () => jsonRes({ ok: false, error: 'refresh 401' }, false, 401);
    await act(async () => { await sys.result.current.refreshSystem(); });
    check('useSystemSettings: refresh 401 toast', toasts.some((t) => t[0] === 'refresh 401'));
    sysFetch = async () => { throw new Error('network'); };
    await act(async () => { await sys.result.current.refreshSystem(); });
    check('useSystemSettings: refresh network toast', toasts.some((t) => /Ошибка сети при обновлении/.test(t[0])));
    sysFetch = async () => jsonRes({ ok: false, error: 'refresh 500' }, false, 500);
    await act(async () => { await sys.result.current.refreshSystem(); });
    check('useSystemSettings: refresh other error toast', toasts.some((t) => t[0] === 'refresh 500'));
    sysFetch = async () => jsonRes({ ok: false, error: 'load fail' }, false, 500);
    await act(async () => { await sys.result.current.loadSystem(); });
    check('useSystemSettings: loadSystem error clears state', sys.result.current.system === null && sys.result.current.sysDraft === null);

    sysFetch = async () => jsonRes({ ok: true, system: sysSystem({ appUrl: 'https://after-webhook.example' }) });
    await act(async () => { await sys.result.current.applyWebhook(); });
    check('useSystemSettings: applyWebhook success toast and system update', toasts.some((t) => t[0] === 'Вебхук применён') && sys.result.current.system?.appUrl === 'https://after-webhook.example');
    sysFetch = async () => jsonRes({ ok: false, error: 'webhook fail' }, false, 400);
    await act(async () => { await sys.result.current.applyWebhook(); });
    check('useSystemSettings: applyWebhook error toast', toasts.some((t) => t[0] === 'webhook fail'));
    sysFetch = async () => { throw new Error('network'); };
    await act(async () => { await sys.result.current.applyWebhook(); });
    check('useSystemSettings: applyWebhook network toast', toasts.some((t) => /Ошибка сети при применении/.test(t[0])));
    act(() => sys.result.current.clearSystem());
    check('useSystemSettings: clearSystem', sys.result.current.system === null && sys.result.current.sysDraft === null);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('useAdminActions: handlers and derived flags', async () => {
  const calls = { tabs: [], sidebar: [], resetChat: 0, resetSystem: 0, logout: 0, groups: [], notices: [], remove: 0, save: 0 };
  const shell = {
    setTab: (v) => calls.tabs.push(v),
    setSidebarOpen: (v) => calls.sidebar.push(v),
    resetChatDraft: () => { calls.resetChat++; },
    resetSystem: () => { calls.resetSystem++; },
    logout: async () => { calls.logout++; },
    openGroup: (groupId) => calls.groups.push(groupId),
    removeInactiveChat: () => { calls.remove++; },
    save: () => { calls.save++; },
    setNotices: (v) => calls.notices.push(v),
    draft: { enabled: true },
    chatData: { info: { id: -1 } },
    user: { global: true },
    system: { adminIds: [] },
    chats: [{ id: -1 }],
  };
  const hook = renderHook(() => useAdminActions(shell));
  const a = hook.result.current;
  check('useAdminActions: derived flags', a.renderTabs === true && a.showChatChrome === true && a.noChats === false && a.chatsCount === 1);
  a.onGroupOpen('main');
  a.onOpenSidebar();
  a.onRemoveInactive();
  a.onSave();
  a.onOverview();
  a.onOpenSystem();
  a.onDismissNotices();
  await act(async () => { await a.onLogout(); });
  a.onReset();
  check(
    'useAdminActions: all handlers wired',
    calls.groups[0] === 'main' && calls.sidebar.includes(true) && calls.sidebar.includes(false) && calls.remove === 1 && calls.save === 1 && calls.tabs.includes('overview') && calls.tabs.includes('system') && calls.logout === 1 && calls.notices.some((n) => Array.isArray(n) && n.length === 0) && calls.resetChat === 1 && calls.resetSystem === 1,
    JSON.stringify(calls)
  );
  const emptyHook = renderHook(() => useAdminActions({ ...shell, draft: null, chatData: null, user: { global: false }, system: null, chats: [] }));
  check('useAdminActions: empty state flags', emptyHook.result.current.renderTabs === false && emptyHook.result.current.showChatChrome === false && emptyHook.result.current.noChats === true && emptyHook.result.current.chatsCount === 0);
  cleanup();
  assertDone();
});
