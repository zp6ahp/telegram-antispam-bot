import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  React, render, screen, fireEvent, waitFor, cleanup, act, createChecker, jsonRes,
} from './ui-interactive-helpers.mjs';
import AdminAlerts from '../components/admin/AdminAlerts.js';
import CronCard from '../components/system/CronCard.js';
import AdminApp from '../components/AdminApp.js';
import SettingsTabs from '../components/SettingsTabs.js';
import SecretInput from '../components/system/SecretInput.js';
import { sanitizeSettings } from '../lib/settings.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('admin alerts and cron status refresh', async () => {
  const origFetch = globalThis.fetch;
  try {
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

    // CronCard: HTTP-ошибка и сетевая ошибка обновления
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'cron fail' }, false, 500);
    render(React.createElement(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://x' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Обновить/ })); });
    await waitFor(() => assert.ok(screen.getByText('cron fail')));
    check('CronCard: HTTP error shown', Boolean(screen.getByText('cron fail')));
    cleanup();

    globalThis.fetch = async () => { throw new Error('network down'); };
    render(React.createElement(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://x' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Обновить/ })); });
    await waitFor(() => assert.ok(screen.getByText(/Ошибка сети/)));
    check('CronCard: network error shown', Boolean(screen.getByText(/Ошибка сети/)));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('AdminApp: login, chat selection and save', async () => {
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  const origScroll = window.scrollTo;
  window.confirm = () => true;
  window.scrollTo = () => {};
  try {
    // --- AdminApp: login -> chat selection -> save ---
    let meAuthed = false;
    const baseSettings = sanitizeSettings({});
    const mkChat = (id, title) => ({
      info: { id, title, active: true, type: 'supergroup' },
      settings: JSON.parse(JSON.stringify(baseSettings)),
      stats: { messages: 1, spam: 0, warns: 0, punishments: 0, captchaPass: 0, captchaFail: 0, daily: {} },
      logs: [],
    });
    const chat1 = mkChat(-100, 'Первый чат');
    const chat2 = mkChat(-200, 'Второй чат');
    const chatFetches = [];
    let savedBody = null;
    let loginPayload = null;
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      const method = init.method || 'GET';
      if (u === '/api/auth/me') {
        if (!meAuthed) {
          return jsonRes(
            { ok: false, error: 'Не авторизован.', setupRequired: false, setupCodeConfigured: false },
            false,
            401
          );
        }
        return jsonRes({
          ok: true,
          user: { name: 'Admin', via: 'password', global: true },
          chats: [chat1.info, chat2.info],
          accessWarning: false,
        });
      }
      if (u === '/api/auth/login') {
        loginPayload = JSON.parse(init.body);
        meAuthed = true;
        return jsonRes({ ok: true, user: { id: 0 } });
      }
      if (u === '/api/auth/logout') return jsonRes({ ok: true });
      if (u === '/api/admin/system' && method === 'GET') {
        return jsonRes({
          ok: true,
          system: { adminIds: [], appUrlPanel: '', appUrl: 'https://x', cron: null, serverNow: Date.now() },
        });
      }
      if (u === '/api/admin/chats/-100' && method === 'GET') {
        chatFetches.push(u);
        return jsonRes({ ok: true, chat: chat1 });
      }
      if (u === '/api/admin/chats/-200' && method === 'GET') {
        chatFetches.push(u);
        return jsonRes({ ok: true, chat: chat2 });
      }
      if (u === '/api/admin/chats/-200' && method === 'PUT') {
        savedBody = JSON.parse(init.body);
        chat2.settings = savedBody.settings;
        return jsonRes({ ok: true, settings: savedBody.settings });
      }
      throw new Error(`unexpected fetch ${u} ${method}`);
    };
    render(React.createElement(AdminApp));
    await waitFor(() => assert.ok(screen.getByLabelText('Пароль администратора')));
    fireEvent.change(screen.getByLabelText('Пароль администратора'), { target: { value: 'password123' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
    });
    await waitFor(() => assert.ok(screen.getByRole('heading', { name: 'Первый чат' })));
    await waitFor(() => assert.ok(screen.getByText(/Активность за 7 дней/)));
    check('AdminApp: login flow shows panel', loginPayload?.password === 'password123');

    fireEvent.click(screen.getByRole('button', { name: /Второй чат/ }));
    await waitFor(() => assert.ok(screen.getByRole('heading', { name: 'Второй чат' })));
    await waitFor(() => assert.ok(chatFetches.includes('/api/admin/chats/-200')));
    check('AdminApp: chat selection loads second chat', chatFetches.includes('/api/admin/chats/-200'));

    const modToggle = screen.getByRole('checkbox', { name: /Модерация включена/ });
    fireEvent.click(modToggle);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    });
    await waitFor(() => assert.ok(savedBody));
    check('AdminApp: save sends updated chat settings', savedBody?.settings?.enabled === false);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
    window.scrollTo = origScroll;
  }
  assertDone();
});

test('SettingsTabs: interactions on all chat settings tabs', async () => {
    // --- SettingsTabs: все вкладки и базовые интеракции ---
    const draft = sanitizeSettings({});
    for (const tab of ['text', 'newbies', 'rules', 'warnings']) {
      const calls = [];
      const { container } = render(
        React.createElement(SettingsTabs, { tab, draft, setField: (p, v) => calls.push([p, v]) })
      );
      for (const cb of container.querySelectorAll('input[type="checkbox"]')) {
        fireEvent.click(cb);
      }
      const select = container.querySelector('select');
      if (select && select.options[1]) fireEvent.change(select, { target: { value: select.options[1].value } });
      const number = container.querySelector('input[type="number"]');
      if (number) fireEvent.change(number, { target: { value: '5' } });
      const textarea = container.querySelector('textarea');
      if (textarea) fireEvent.change(textarea, { target: { value: 'изменено' } });
      check(`SettingsTabs ${tab}: interactions call setField`, calls.length > 0, JSON.stringify(calls));
      cleanup();
    }
  assertDone();
});

test('cron tick pauses while tab hidden', async () => {
  const origFetch = globalThis.fetch;
  const origSetInterval = globalThis.setInterval;
  const origClearInterval = globalThis.clearInterval;
  const intervals = new Map();
  const cleared = [];
  let nextId = 1;
  globalThis.setInterval = (fn, ms) => {
    const id = nextId++;
    intervals.set(id, { fn, ms });
    return id;
  };
  globalThis.clearInterval = (id) => {
    cleared.push(id);
    intervals.delete(id);
  };
  const proto = Object.getPrototypeOf(document);
  const desc = Object.getOwnPropertyDescriptor(proto, 'hidden');
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  globalThis.fetch = async (url) => {
    if (String(url) === '/api/admin/system/cron') {
      return jsonRes({ ok: true, cron: null, serverNow: Date.now() });
    }
    throw new Error('unexpected fetch ' + url);
  };
  try {
    render(React.createElement(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://x' }));
    check('useCronStatus: tick interval started when visible', intervals.size === 1, JSON.stringify([...intervals.keys()]));
    const firstId = [...intervals.keys()][0];
    hidden = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check('useCronStatus: tick interval stopped when hidden', cleared.includes(firstId) && intervals.size === 0, JSON.stringify({ cleared, size: intervals.size }));
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check('useCronStatus: tick interval restarted when visible', intervals.size === 1 && !cleared.includes([...intervals.keys()][0]), JSON.stringify({ cleared, size: intervals.size }));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    globalThis.setInterval = origSetInterval;
    globalThis.clearInterval = origClearInterval;
    if (desc) Object.defineProperty(document, 'hidden', desc);
    else delete document.hidden;
  }
  assertDone();
});

test('SecretInput and CronCard copy URL', async () => {
  const origFetch = globalThis.fetch;
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const savedSetTimeout = globalThis.setTimeout;
  try {
    // --- SecretInput: показать/скрыть, копировать, ввод ---
    let copiedText = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (v) => { copiedText = v; } },
    });
    const secretChanges = [];
    const si = render(
      React.createElement(SecretInput, {
        name: 'test-secret',
        value: 'secret-value',
        onChange: (v) => secretChanges.push(v),
        placeholder: 'p',
      })
    );
    const secretInput = si.container.querySelector('input[name="test-secret"]');
    check('SecretInput: initially password', secretInput.type === 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    check('SecretInput: toggle shows value', secretInput.type === 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    check('SecretInput: toggle hides value again', secretInput.type === 'password');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Копировать' }));
    });
    await waitFor(() => assert.ok(copiedText === 'secret-value'));
    check('SecretInput: copy writes clipboard', copiedText === 'secret-value' && Boolean(screen.getByText('Скопировано ✓')));
    fireEvent.change(secretInput, { target: { value: 'new-secret' } });
    check('SecretInput: change calls onChange', secretChanges.includes('new-secret'));
    cleanup();

    // --- CronCard: копирование URL ---
    globalThis.setTimeout = (fn, ms, ...args) => (ms === 2000 ? 0 : savedSetTimeout(fn, ms, ...args));
    copiedText = '';
    globalThis.fetch = async (url) => {
      if (String(url) === '/api/admin/system/cron') return jsonRes({ ok: true, cron: null, serverNow: Date.now() });
      throw new Error('unexpected fetch ' + url);
    };
    render(React.createElement(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://app.example' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Копировать URL' }));
    });
    check('CronCard: copies cron URL', copiedText === 'https://app.example/api/cron/ads', copiedText);
    const secretField = document.querySelector('input[name="cron-secret"]');
    fireEvent.change(secretField, { target: { value: 'my-secret-123' } });
    check('CronCard: secret field is editable', secretField.value === 'my-secret-123' && secretField.type === 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    check('CronCard: secret visibility toggle works', document.querySelector('input[name="cron-secret"]').type === 'text');
    copiedText = '';
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Копировать имя' }));
    });
    check('CronCard: copies X-Cron-Secret header name', copiedText === 'X-Cron-Secret', copiedText);
    copiedText = '';
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Копировать секрет' }));
    });
    check('CronCard: copies secret value without Bearer prefix', copiedText === 'my-secret-123', copiedText);
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    globalThis.setTimeout = savedSetTimeout;
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete navigator.clipboard;
  }
  assertDone();
});
