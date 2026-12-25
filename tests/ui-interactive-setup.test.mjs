import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  React, render, screen, fireEvent, waitFor, cleanup, act, renderHook, createChecker, jsonRes,
} from './ui-interactive-helpers.mjs';
import SetupScreen from '../components/SetupScreen.js';
import LoginScreen from '../components/LoginScreen.js';
import { initOnce, resetInitOnce } from '../components/admin/initOnce.js';
import useAdminSessionActions from '../components/admin/useAdminSessionActions.js';
import useAdminInit from '../components/admin/useAdminInit.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('setup and login screens', async () => {
  const origFetch = globalThis.fetch;
  try {
    // SetupScreen: успешная отправка формы
    let setupPayload = null;
    let setupDone = null;
    globalThis.fetch = async (url, init) => {
      if (String(url) === '/api/setup/init') {
        setupPayload = JSON.parse(init.body);
        return jsonRes({ ok: true, user: { id: 0, name: 'Admin' } });
      }
      throw new Error('unexpected fetch ' + url);
    };
    render(
      React.createElement(SetupScreen, {
        setupCodeConfigured: true,
        onDone: (data) => { setupDone = data; },
        onSwitchToLogin: () => {},
      })
    );
    fireEvent.change(screen.getByLabelText(/Пароль администратора/i), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText(/Повторите пароль/i), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText(/Ваш Telegram ID/i), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText(/Код первого входа/i), { target: { value: '2468' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Завершить настройку' }));
    });
    await waitFor(() => assert.ok(setupDone));
    check('SetupScreen: submit sends payload and calls onDone', setupPayload?.password === 'password123' && setupPayload?.adminIds === '123456' && setupPayload?.setupCode === '2468' && setupDone?.ok === true, JSON.stringify(setupPayload));
    cleanup();

    // SetupScreen: ошибка несовпадения паролей
    render(React.createElement(SetupScreen, { setupCodeConfigured: true, onDone: () => {}, onSwitchToLogin: () => {} }));
    fireEvent.change(screen.getByLabelText(/Пароль администратора/i), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText(/Повторите пароль/i), { target: { value: 'other12345' } });
    fireEvent.change(screen.getByLabelText(/Код первого входа/i), { target: { value: '2468' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Завершить настройку' })); });
    check('SetupScreen: mismatched passwords validation', Boolean(screen.getByText('Пароли не совпадают.')));
    cleanup();

    // SetupScreen: код не настроен — кнопка disabled
    render(React.createElement(SetupScreen, { setupCodeConfigured: false, onDone: () => {}, onSwitchToLogin: () => {} }));
    check('SetupScreen: missing code disables submit', screen.getByRole('button', { name: 'Завершить настройку' }).disabled === true);
    cleanup();

    // LoginScreen: вход по паролю
    let loggedIn = false;
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/auth/login') return jsonRes({ ok: true, user: { id: 0 } });
      throw new Error('unexpected fetch ' + url);
    };
    render(React.createElement(LoginScreen, { onLoggedIn: () => { loggedIn = true; }, notice: '' }));
    fireEvent.change(screen.getByLabelText('Пароль администратора'), { target: { value: 'password123' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Войти' })); });
    await waitFor(() => assert.ok(loggedIn));
    check('LoginScreen: successful login calls onLoggedIn', loggedIn === true);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('initOnce handles Telegram WebApp initData', async () => {
  const origFetch = globalThis.fetch;
  const hadTelegram = Object.prototype.hasOwnProperty.call(window, 'Telegram');
  const origTelegram = window.Telegram;
  const origUrl = window.location.href;
  try {
    window.history.replaceState({}, '', '/admin?chat=-555');
    resetInitOnce();
    let calledUrl = null;
    globalThis.fetch = async (url) => {
      calledUrl = String(url);
      return jsonRes({ ok: true, user: { id: 1 } });
    };
    window.Telegram = { WebApp: { initData: 'query_id=1', ready: () => {}, expand: () => {} } };
    let res = await initOnce();
    check('initOnce: valid initData posts and returns preferred chat', calledUrl === '/api/auth/telegram' && res.authError === '' && res.preferredChat === '-555', JSON.stringify(res));

    resetInitOnce();
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'bad init' }, false, 401);
    res = await initOnce();
    check('initOnce: auth error returned', res.authError === 'bad init', JSON.stringify(res));

    resetInitOnce();
    globalThis.fetch = async () => { throw new Error('network'); };
    res = await initOnce();
    check('initOnce: network error returned', /Ошибка сети/.test(res.authError), JSON.stringify(res));

    resetInitOnce();
    window.Telegram = undefined;
    let fetchCalled = false;
    globalThis.fetch = async () => { fetchCalled = true; return jsonRes({ ok: true }); };
    res = await initOnce();
    check('initOnce: no initData skips fetch', fetchCalled === false && res.authError === '' && res.preferredChat === '-555', JSON.stringify(res));
    resetInitOnce();
  } finally {
    globalThis.fetch = origFetch;
    if (hadTelegram) window.Telegram = origTelegram;
    else delete window.Telegram;
    window.history.replaceState({}, '', origUrl);
    resetInitOnce();
  }
  assertDone();
});

test('useAdminSessionActions: loadMe, logout, handleSetupDone', async () => {
  const origFetch = globalThis.fetch;
  const origUrl = window.location.href;
  const calls = {
    users: [],
    chats: [],
    active: [],
    notices: [],
    setupReq: [],
    setupCode: [],
    access: [],
    loginForm: [],
    phase: [],
    clear: 0,
    loadSystem: 0,
    toasts: [],
  };
  const makeParams = () => ({
    setUser: (v) => calls.users.push(v),
    setChats: (v) => calls.chats.push(typeof v === 'function' ? v([]) : v),
    setActiveChatId: (v) => calls.active.push(v),
    setNotices: (v) => calls.notices.push(typeof v === 'function' ? v([]) : v),
    setSetupRequired: (v) => calls.setupReq.push(v),
    setSetupCodeConfigured: (v) => calls.setupCode.push(v),
    setAccessWarning: (v) => calls.access.push(v),
    setShowLoginForm: (v) => calls.loginForm.push(v),
    setPhase: (v) => calls.phase.push(v),
    clearSystem: () => { calls.clear++; },
    loadSystem: async () => { calls.loadSystem++; },
    showToast: (m, k) => calls.toasts.push([m, k]),
    onNoChatsGlobal: () => {},
  });
  const hook = renderHook((p) => useAdminSessionActions(p), { initialProps: makeParams() });
  try {
    window.history.replaceState({}, '', '/admin?chat=-200');
    // Успешная загрузка /me: приоритет чата из URL, глобальный админ
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/auth/me') {
        return jsonRes({
          ok: true,
          user: { name: 'Admin', via: 'password', global: true },
          chats: [{ id: -100, active: true }, { id: -200, active: true }],
          accessWarning: true,
        });
      }
      throw new Error('unexpected fetch ' + url);
    };
    await act(async () => { await hook.result.current.loadMe(); });
    check(
      'useAdminSessionActions: loadMe success selects preferred chat',
      calls.loadSystem === 1 && calls.active.at(-1) === -200 && calls.users.at(-1)?.name === 'Admin' && calls.access.at(-1) === true && calls.phase.at(-1) === 'ready' && calls.loginForm.at(-1) === false,
      JSON.stringify(calls)
    );

    // 401: сброс состояния и переход на логин
    const clearBefore = calls.clear;
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'Не авторизован.', setupRequired: false, setupCodeConfigured: false }, false, 401);
    await act(async () => { await hook.result.current.loadMe(); });
    check(
      'useAdminSessionActions: 401 resets session and shows notice',
      calls.clear === clearBefore + 1 && calls.users.at(-1) === null && calls.active.at(-1) === null && calls.setupReq.at(-1) === false && calls.setupCode.at(-1) === false && calls.phase.at(-1) === 'login' && calls.notices.at(-1)?.includes('Не авторизован.'),
      JSON.stringify(calls)
    );

    // 401 setupRequired=true: без notice
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'Требуется настройка', setupRequired: true, setupCodeConfigured: true }, false, 401);
    await act(async () => { await hook.result.current.loadMe(); });
    check('useAdminSessionActions: 401 setupRequired enables setup', calls.setupReq.at(-1) === true && calls.setupCode.at(-1) === true && calls.phase.at(-1) === 'login');

    // Не-401 ошибка API
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'server fail' }, false, 500);
    await act(async () => { await hook.result.current.loadMe(); });
    check('useAdminSessionActions: non-401 error logs in with notice', calls.phase.at(-1) === 'login' && calls.notices.at(-1)?.includes('server fail'), JSON.stringify(calls.notices.slice(-2)));

    // Сетевая ошибка
    globalThis.fetch = async () => { throw new Error('network down'); };
    await act(async () => { await hook.result.current.loadMe(); });
    check('useAdminSessionActions: network error handled', calls.phase.at(-1) === 'login' && calls.notices.at(-1)?.some((n) => /Ошибка сети при проверке авторизации/.test(n)), JSON.stringify(calls.notices.at(-1)));

    // logout
    let logoutCalled = false;
    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === '/api/auth/logout' && init.method === 'POST') { logoutCalled = true; return jsonRes({ ok: true }); }
      throw new Error('unexpected fetch ' + url);
    };
    const clearBeforeLogout = calls.clear;
    await act(async () => { await hook.result.current.logout(); });
    check('useAdminSessionActions: logout clears session', logoutCalled && calls.clear === clearBeforeLogout + 1 && calls.users.at(-1) === null && calls.phase.at(-1) === 'login' && JSON.stringify(calls.notices.at(-1)) === '[]');

    // handleLoggedIn
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/auth/me') return jsonRes({ ok: true, user: { name: 'Admin', via: 'password', global: false }, chats: [], accessWarning: false });
      throw new Error('unexpected fetch ' + url);
    };
    const phaseBefore = calls.phase.length;
    await act(async () => { await hook.result.current.handleLoggedIn(); });
    check('useAdminSessionActions: handleLoggedIn reloads session', calls.phase.slice(phaseBefore).includes('checking') && calls.phase.at(-1) === 'ready' && calls.users.at(-1)?.name === 'Admin');

    // handleSetupDone: разные webhookResult
    globalThis.fetch = async () => jsonRes({ ok: true, user: { name: 'Admin', via: 'password', global: true }, chats: [], accessWarning: false });
    await act(async () => { await hook.result.current.handleSetupDone({ webhookResult: { ok: true } }); });
    check('useAdminSessionActions: setupDone webhook ok toast', calls.toasts.at(-1)?.[0] === 'Настройка завершена, вебхук применён');
    await act(async () => { await hook.result.current.handleSetupDone({ webhookResult: { ok: false, skipped: false, message: 'bad webhook' } }); });
    check('useAdminSessionActions: setupDone webhook error toast', calls.toasts.at(-1)?.[1] === 'error' && /bad webhook/.test(calls.toasts.at(-1)?.[0] || ''));
    await act(async () => { await hook.result.current.handleSetupDone({}); });
    check('useAdminSessionActions: setupDone default toast', calls.toasts.at(-1)?.[0] === 'Панель настроена');
    await act(async () => { await hook.result.current.handleSetupDone({ webhookResult: { ok: false, skipped: true } }); });
    check('useAdminSessionActions: setupDone skipped webhook default toast', calls.toasts.at(-1)?.[0] === 'Панель настроена');
    await act(async () => { await hook.result.current.handleSetupDone(null); });
    check('useAdminSessionActions: setupDone non-object result default toast', calls.toasts.at(-1)?.[0] === 'Панель настроена');
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.history.replaceState({}, '', origUrl);
  }
  assertDone();
});

test('useAdminInit: initOnce and error handling', async () => {
  const origFetch = globalThis.fetch;
  const hadTelegram = Object.prototype.hasOwnProperty.call(window, 'Telegram');
  const origTelegram = window.Telegram;
  const origUrl = window.location.href;
  const calls = { loadMe: [], notices: [], phases: [] };
  const makeProps = (overrides = {}) => ({
    loadMe: async (preferred) => { calls.loadMe.push(preferred); },
    setNotices: (fn) => calls.notices.push(typeof fn === 'function' ? fn([]) : fn),
    setPhase: (v) => calls.phases.push(v),
    ...overrides,
  });
  try {
    window.history.replaceState({}, '', '/admin?chat=-777');

    // Успешная инициализация с initData
    resetInitOnce();
    window.Telegram = { WebApp: { initData: 'q=1', ready: () => {}, expand: () => {} } };
    let fetchUrl = null;
    globalThis.fetch = async (url) => { fetchUrl = String(url); return jsonRes({ ok: true, user: { id: 1 } }); };
    renderHook((p) => useAdminInit(p), { initialProps: makeProps() });
    await waitFor(() => assert.ok(calls.loadMe.includes('-777')));
    check('useAdminInit: success loads preferred chat after initData', fetchUrl === '/api/auth/telegram' && calls.loadMe.at(-1) === '-777' && calls.notices.length === 0, JSON.stringify({ fetchUrl, calls }));
    cleanup();

    // Ошибка authError из initOnce добавляется в notices, loadMe всё равно вызывается
    resetInitOnce();
    calls.loadMe.length = 0;
    calls.notices.length = 0;
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'bad init' }, false, 401);
    renderHook((p) => useAdminInit(p), { initialProps: makeProps() });
    await waitFor(() => assert.ok(calls.notices.some((n) => Array.isArray(n) && n.includes('bad init'))));
    check('useAdminInit: authError added to notices', calls.loadMe.includes('-777'), JSON.stringify(calls));
    cleanup();

    // Ошибка loadMe -> phase login + notice
    resetInitOnce();
    calls.loadMe.length = 0;
    calls.notices.length = 0;
    calls.phases.length = 0;
    delete window.Telegram;
    globalThis.fetch = async () => { throw new Error('unexpected fetch'); };
    renderHook((p) => useAdminInit(p), { initialProps: makeProps({ loadMe: async () => { throw new Error('load me boom'); } }) });
    await waitFor(() => assert.ok(calls.phases.includes('login')));
    check('useAdminInit: loadMe error sets login and notice', calls.notices.some((n) => Array.isArray(n) && n.includes('Не удалось инициализировать панель.')), JSON.stringify(calls));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    if (hadTelegram) window.Telegram = origTelegram;
    else delete window.Telegram;
    window.history.replaceState({}, '', origUrl);
    resetInitOnce();
  }
  assertDone();
});
