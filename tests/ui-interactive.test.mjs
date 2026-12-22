import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import('react')).default;
const { render, screen, fireEvent, waitFor, cleanup, act } = await import('@testing-library/react');

const SetupScreen = (await import('../components/SetupScreen.js')).default;
const LoginScreen = (await import('../components/LoginScreen.js')).default;
const AdCard = (await import('../components/ads/AdCard.js')).default;
const AdminAlerts = (await import('../components/admin/AdminAlerts.js')).default;
const CronCard = (await import('../components/system/CronCard.js')).default;

afterEach(() => cleanup());

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

test('interactive UI components', async () => {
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

    // AdCard: кнопки
    const actions = [];
    render(
      React.createElement(AdCard, {
        ad: { id: 'a1', name: 'Пост', text: 'Текст', enabled: false, retryCount: 5, lastError: 'bad', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
        isBusy: false,
        onSend: () => actions.push('send'),
        onToggle: () => actions.push('toggle'),
        onEdit: () => actions.push('edit'),
        onRemove: () => actions.push('remove'),
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить сейчас' }));
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    check('AdCard: action buttons work', actions.join(',') === 'toggle,send,edit,remove', actions.join(','));
    cleanup();

    // AdminAlerts: закрытие уведомления и предупреждение accessWarning
    let dismissed = false;
    render(React.createElement(AdminAlerts, {
      notices: ['Проблема'],
      onDismissNotices: () => { dismissed = true; },
      chatData: null,
      user: { global: true },
      accessWarning: true,
    }));
    check('AdminAlerts: access warning shown', Boolean(screen.getByText(/Не удалось проверить права администратора/)));
    fireEvent.click(screen.getByRole('button', { name: '✕' }));
    check('AdminAlerts: dismiss works', dismissed === true);
    cleanup();

    // CronCard: кнопка обновления и backoff-polling
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/admin/system/cron') {
        return jsonRes({ ok: true, cron: { at: Date.now(), ok: true, runs: 2, sent: 1, failed: 0, deleted: 0 }, serverNow: Date.now() });
      }
      throw new Error('unexpected fetch ' + url);
    };
    render(React.createElement(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://x' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Обновить/ })); });
    await waitFor(() => assert.ok(screen.getByText(/Запусков:/)));
    check('CronCard: manual refresh updates status', Boolean(screen.getByText(/Запусков: 2/)));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL INTERACTIVE UI TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
