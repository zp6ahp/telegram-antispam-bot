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
const { render, screen, fireEvent, waitFor, cleanup, act, renderHook } = await import('@testing-library/react');

const SetupScreen = (await import('../components/SetupScreen.js')).default;
const LoginScreen = (await import('../components/LoginScreen.js')).default;
const AdCard = (await import('../components/ads/AdCard.js')).default;
const AdminAlerts = (await import('../components/admin/AdminAlerts.js')).default;
const CronCard = (await import('../components/system/CronCard.js')).default;
const AdminApp = (await import('../components/AdminApp.js')).default;
const AdsTab = (await import('../components/ads/AdsTab.js')).default;
const SettingsTabs = (await import('../components/SettingsTabs.js')).default;
const { sanitizeSettings } = await import('../lib/settings.js');
const FormattedTextEditor = (await import('../components/ads/FormattedTextEditor.js')).default;
const AdEditor = (await import('../components/ads/AdEditor.js')).default;
const ScheduleFields = (await import('../components/ads/ScheduleFields.js')).default;
const { ScheduleDaysField } = await import('../components/ads/ScheduleFields.js');
const SecretInput = (await import('../components/system/SecretInput.js')).default;
const { makeDraft } = await import('../components/ads/adsSerialize.js');
const useAdminNavigation = (await import('../components/admin/useAdminNavigation.js')).default;
const useAdminSave = (await import('../components/admin/useAdminSave.js')).default;
const useChatActions = (await import('../components/admin/useChatActions.js')).default;
const useSystemSettings = (await import('../components/admin/useSystemSettings.js')).default;
const { initOnce, resetInitOnce } = await import('../components/admin/initOnce.js');
const useAdminSessionActions = (await import('../components/admin/useAdminSessionActions.js')).default;
const useAdminActions = (await import('../components/admin/useAdminActions.js')).default;
const useAdActions = (await import('../components/ads/useAdActions.js')).default;
const useAdminInit = (await import('../components/admin/useAdminInit.js')).default;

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

    let forcedSend = 0;
    render(
      React.createElement(AdCard, {
        ad: { id: 'a2', name: 'Завис', text: 'Текст', enabled: true, manualInFlight: { startedAt: Date.now() }, schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
        isBusy: false,
        onSend: () => {},
        onToggle: () => {},
        onEdit: () => {},
        onRemove: () => {},
        onForceSend: () => { forcedSend++; },
      })
    );
    check('AdCard: unfinished send badge visible', Boolean(screen.getByText('Есть незавершённая отправка')));
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить зависшую отправку' }));
    check('AdCard: force reset button visible and works', forcedSend === 1);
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

test('interactive AdminApp, AdsTab and SettingsTabs', async () => {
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

    // --- AdsTab: create / toggle / send / edit-cancel / delete ---
    let adsList = [
      {
        id: 'a1',
        name: 'Пост 1',
        text: 'Текст поста',
        enabled: true,
        sentCount: 1,
        lastRunAt: 0,
        nextRunAt: Date.now() + 60000,
        schedule: { type: 'daily', time: '12:00', timezone: 'UTC' },
      },
    ];
    let createdPayload = null;
    let togglePayload = null;
    let sendCalled = false;
    let deleteUrl = null;
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      const method = init.method || 'GET';
      if (u.startsWith('/api/admin/ads?') && method === 'GET') {
        return jsonRes({ ok: true, ads: adsList });
      }
      if (u === '/api/admin/ads' && method === 'POST') {
        createdPayload = JSON.parse(init.body);
        const ad = {
          ...createdPayload,
          id: 'a2',
          sentCount: 0,
          nextRunAt: Date.now() + 60000,
          schedule: createdPayload.schedule,
        };
        adsList = [...adsList, ad];
        return jsonRes({ ok: true, ad });
      }
      if (u === '/api/admin/ads' && method === 'PUT') {
        togglePayload = JSON.parse(init.body);
        adsList = adsList.map((a) => (a.id === togglePayload.id ? { ...a, ...togglePayload } : a));
        return jsonRes({ ok: true, ad: adsList.find((a) => a.id === togglePayload.id) });
      }
      if (u === '/api/admin/ads/send' && method === 'POST') {
        sendCalled = true;
        return jsonRes({ ok: true, ad: adsList[0] });
      }
      if (u.startsWith('/api/admin/ads?') && method === 'DELETE') {
        deleteUrl = u;
        const id = new URL(u, 'http://localhost').searchParams.get('id');
        adsList = adsList.filter((a) => a.id !== id);
        return jsonRes({ ok: true, removed: id });
      }
      throw new Error(`unexpected ads fetch ${u} ${method}`);
    };
    render(React.createElement(AdsTab, { chatId: -100, chatTitle: 'Чат' }));
    await waitFor(() => assert.ok(screen.getByText('Пост 1')));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    });
    await waitFor(() => assert.ok(togglePayload));
    check('AdsTab: toggle sends enabled=false', togglePayload?.enabled === false && togglePayload?.id === 'a1', JSON.stringify(togglePayload));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Отправить сейчас' }));
    });
    await waitFor(() => assert.ok(sendCalled));
    check('AdsTab: send now calls send endpoint', sendCalled === true);

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    await waitFor(() => assert.ok(screen.getByText('Редактирование поста')));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => assert.ok(!screen.queryByText('Редактирование поста')));
    check('AdsTab: edit opens and cancel closes editor', true);

    fireEvent.click(screen.getByRole('button', { name: '+ Новый пост' }));
    await waitFor(() => assert.ok(screen.getByText('Новый рекламный пост')));
    const textArea = screen.getAllByPlaceholderText(/Анонс/).find((el) => el.tagName === 'TEXTAREA');
    fireEvent.change(textArea, { target: { value: 'Новый текст' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Создать пост' }));
    });
    await waitFor(() => assert.ok(createdPayload));
    check('AdsTab: create sends payload and reloads list', createdPayload?.text === 'Новый текст' && adsList.length === 2, JSON.stringify(createdPayload));

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Удалить' })[0]);
    });
    await waitFor(() => assert.ok(deleteUrl));
    check('AdsTab: delete calls DELETE and reloads', /id=a1/.test(deleteUrl || ''), deleteUrl || '');
    cleanup();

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
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
    window.scrollTo = origScroll;
  }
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
  assert.equal(fails, 0, `${fails} checks failed`);
});

test('editors, secret input, cron copy and admin hooks', async () => {
  const origPrompt = window.prompt;
  const origConfirm = window.confirm;
  const origFetch = globalThis.fetch;
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  try {
    // --- FormattedTextEditor: форматирование, ссылка, ошибка, отмена ---
    let changed = null;
    let errors = [];
    const r1 = render(
      React.createElement(FormattedTextEditor, {
        value: 'hello',
        onChange: (v) => { changed = v; },
        onError: (e) => errors.push(e),
      })
    );
    const ta1 = r1.container.querySelector('textarea');
    ta1.setSelectionRange(0, 5);
    fireEvent.select(ta1);
    fireEvent.click(screen.getByRole('button', { name: /Жирный/ }));
    check('FormattedTextEditor: bold wraps selection', changed === '<b>hello</b>', String(changed));
    cleanup();

    changed = null;
    errors = [];
    window.prompt = () => 'https://example.com';
    const r2 = render(
      React.createElement(FormattedTextEditor, {
        value: 'site',
        onChange: (v) => { changed = v; },
        onError: (e) => errors.push(e),
      })
    );
    const ta2 = r2.container.querySelector('textarea');
    ta2.setSelectionRange(0, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить ссылку' }));
    check('FormattedTextEditor: link wraps selection', changed === '<a href="https://example.com">site</a>', String(changed));
    cleanup();

    changed = null;
    errors = [];
    window.prompt = () => 'ftp://bad';
    const r3 = render(
      React.createElement(FormattedTextEditor, {
        value: 'site',
        onChange: (v) => { changed = v; },
        onError: (e) => errors.push(e),
      })
    );
    const ta3 = r3.container.querySelector('textarea');
    ta3.setSelectionRange(0, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить ссылку' }));
    check('FormattedTextEditor: invalid link reports error', errors.length === 1 && /http/.test(errors[0]) && changed === null, JSON.stringify({ errors, changed }));
    cleanup();

    changed = null;
    errors = [];
    window.prompt = () => null;
    const r4 = render(
      React.createElement(FormattedTextEditor, {
        value: '',
        onChange: (v) => { changed = v; },
        onError: (e) => errors.push(e),
      })
    );
    const ta4 = r4.container.querySelector('textarea');
    ta4.setSelectionRange(0, 0);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить ссылку' }));
    fireEvent.click(screen.getByRole('button', { name: /Жирный/ }));
    check('FormattedTextEditor: cancelled prompt and placeholder format', changed === '<b>жирный текст</b>' && errors.length === 0, JSON.stringify({ changed, errors }));
    cleanup();

    // --- AdEditor: все типы расписания, дни недели, тумблеры, кнопки ---
    let adSave = 0;
    let adCancel = 0;
    function AdEditorHarness() {
      const [draft, setDraft] = React.useState(() => makeDraft(null));
      const setField = (k, v) => setDraft((prev) => ({ ...prev, [k]: v }));
      return React.createElement(AdEditor, {
        draft,
        setDraftField: setField,
        saving: false,
        onSave: () => { adSave++; },
        onCancel: () => { adCancel++; },
        onError: () => {},
      });
    }
    const ed = render(React.createElement(AdEditorHarness));
    const schedSelect = ed.container.querySelector('select');
    fireEvent.change(schedSelect, { target: { value: 'weekly' } });
    const dayBtns = ed.container.querySelectorAll('.day-btn');
    fireEvent.click(dayBtns[0]);
    fireEvent.click(dayBtns[0]);
    fireEvent.change(ed.container.querySelector('input[type="time"]'), { target: { value: '09:30' } });
    fireEvent.change(ed.container.querySelector('input[placeholder="Например: Анонс вебинара"]'), { target: { value: 'Название' } });
    fireEvent.change(ed.container.querySelector('textarea'), { target: { value: 'Текст' } });
    for (const cb of ed.container.querySelectorAll('input[type="checkbox"]')) fireEvent.click(cb);
    fireEvent.change(schedSelect, { target: { value: 'once' } });
    fireEvent.change(ed.container.querySelector('input[type="datetime-local"]'), { target: { value: '2026-12-31T10:00' } });
    fireEvent.change(schedSelect, { target: { value: 'interval' } });
    fireEvent.change(ed.container.querySelector('input[type="number"]'), { target: { value: '6' } });
    fireEvent.change(schedSelect, { target: { value: 'daily' } });
    fireEvent.change(ed.container.querySelector('input[type="time"]'), { target: { value: '12:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать пост' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    check('AdEditor: schedule types, days, toggles and actions', adSave === 1 && adCancel === 1, JSON.stringify({ adSave, adCancel }));
    cleanup();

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
    const origSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...args) => (ms === 2000 ? 0 : origSetTimeout(fn, ms, ...args));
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
    cleanup();
    globalThis.setTimeout = origSetTimeout;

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
    window.prompt = origPrompt;
    window.confirm = origConfirm;
    globalThis.fetch = origFetch;
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete navigator.clipboard;
  }
  assert.equal(fails, 0, `${fails} checks failed`);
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
  assert.equal(fails, 0, `${fails} checks failed`);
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
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.history.replaceState({}, '', origUrl);
  }
  assert.equal(fails, 0, `${fails} checks failed`);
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
  assert.equal(fails, 0, `${fails} checks failed`);
});

test('useAdActions: validation, save, toggle, sendNow, remove', async () => {
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  const notices = [];
  const drafts = [];
  let loads = 0;
  const baseDraft = {
    id: '',
    name: '',
    text: '',
    photoUrl: '',
    buttonText: '',
    buttonUrl: '',
    pin: false,
    disableNotification: false,
    deleteAfterMinutes: 0,
    enabled: true,
    schedType: 'daily',
    schedTime: '12:00',
    schedDays: [1],
    schedInterval: 24,
    schedRunAtLocal: '',
    timezone: 'UTC',
  };
  let draft = baseDraft;
  const hook = renderHook(
    ({ d }) =>
      useAdActions({
        chatId: -1,
        draft: d,
        setDraft: (v) => drafts.push(typeof v === 'function' ? v(d) : v),
        setNotice: (v) => notices.push(v),
        load: async () => { loads++; },
      }),
    { initialProps: { d: draft } }
  );
  try {
    // Валидация
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: empty text rejected', /Введите текст/.test(notices.at(-1)?.text || ''));

    draft = { ...baseDraft, text: 'hi', schedType: 'once', schedRunAtLocal: '' };
    hook.rerender({ d: draft });
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: once without date rejected', /Укажите дату и время/.test(notices.at(-1)?.text || ''));

    draft = { ...baseDraft, text: 'hi', schedType: 'weekly', schedDays: [] };
    hook.rerender({ d: draft });
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: weekly without days rejected', /Выберите хотя бы один день/.test(notices.at(-1)?.text || ''));

    // Сохранение: успех
    const calls = [];
    draft = { ...baseDraft, text: 'hi' };
    hook.rerender({ d: draft });
    globalThis.fetch = async (url, init = {}) => {
      calls.push([String(url), init.method || 'GET', init.body ? JSON.parse(init.body) : null]);
      return jsonRes({ ok: true, ad: { id: 'new1' } });
    };
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: create post success', calls[0]?.[0] === '/api/admin/ads' && calls[0]?.[1] === 'POST' && notices.at(-1)?.kind === 'ok' && /Пост создан/.test(notices.at(-1)?.text || '') && loads === 1 && drafts.includes(null), JSON.stringify({ calls, notices: notices.slice(-2), drafts, loads }));

    // Сохранение: ошибка API и сеть
    draft = { ...baseDraft, id: 'a1', text: 'hi' };
    hook.rerender({ d: draft });
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'save fail' }, false, 400);
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: save API error notice', notices.at(-1)?.text === 'save fail' && notices.at(-1)?.kind === 'error');
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await hook.result.current.save(); });
    check('useAdActions: save network error notice', /Ошибка сети при сохранении/.test(notices.at(-1)?.text || ''));

    // toggleEnabled
    const ad = { id: 'a1', name: 'Ad', enabled: true, schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } };
    const toggleCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      toggleCalls.push([String(url), init.method || 'GET', JSON.parse(init.body || '{}')]);
      return jsonRes({ ok: true });
    };
    await act(async () => { await hook.result.current.toggleEnabled(ad); });
    check('useAdActions: toggle success reloads', toggleCalls[0]?.[1] === 'PUT' && toggleCalls[0]?.[2]?.enabled === false && hook.result.current.busyId === '');

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'toggle fail' }, false, 400);
    await act(async () => { await hook.result.current.toggleEnabled(ad); });
    check('useAdActions: toggle API error notice', notices.at(-1)?.text === 'toggle fail');
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await hook.result.current.toggleEnabled(ad); });
    check('useAdActions: toggle network error notice', notices.at(-1)?.text === 'Ошибка сети.');

    // sendNow
    globalThis.fetch = async () => jsonRes({ ok: true, ad });
    await act(async () => { await hook.result.current.sendNow(ad); });
    check('useAdActions: sendNow success notice', /отправлен в чат/.test(notices.at(-1)?.text || '') && notices.at(-1)?.kind === 'ok');

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'send fail' }, false, 400);
    await act(async () => { await hook.result.current.sendNow(ad); });
    check('useAdActions: sendNow API error notice', notices.at(-1)?.text === 'send fail');
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await hook.result.current.sendNow(ad); });
    check('useAdActions: sendNow network error notice', /Ошибка сети при отправке/.test(notices.at(-1)?.text || ''));

    // remove: отмена confirm
    window.confirm = () => false;
    let deleteFetch = false;
    globalThis.fetch = async () => { deleteFetch = true; return jsonRes({ ok: true }); };
    await act(async () => { await hook.result.current.remove(ad); });
    check('useAdActions: remove cancelled by confirm', deleteFetch === false);

    // remove: успех, ошибка API, сеть
    window.confirm = () => true;
    globalThis.fetch = async () => jsonRes({ ok: true });
    await act(async () => { await hook.result.current.remove(ad); });
    check('useAdActions: remove success notice', notices.at(-1)?.text === 'Пост удалён.');

    globalThis.fetch = async () => jsonRes({ ok: false, error: 'del fail' }, false, 400);
    await act(async () => { await hook.result.current.remove(ad); });
    check('useAdActions: remove API error notice', notices.at(-1)?.text === 'del fail');
    globalThis.fetch = async () => { throw new Error('network'); };
    await act(async () => { await hook.result.current.remove(ad); });
    check('useAdActions: remove network error notice', /Ошибка сети при удалении/.test(notices.at(-1)?.text || ''));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
  }
  assert.equal(fails, 0, `${fails} checks failed`);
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
  assert.equal(fails, 0, `${fails} checks failed`);
});

test('ScheduleFields / ScheduleDaysField: switching schedule types and onChange', async () => {
  function Harness() {
    const [draft, setDraft] = React.useState(() => makeDraft(null));
    const setDraftField = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(ScheduleFields, { draft, setDraftField }),
      React.createElement(ScheduleDaysField, { draft, setDraftField })
    );
  }
  const { container } = render(React.createElement(Harness));
  const select = container.querySelector('select');
  check('ScheduleFields: default daily has time field', select?.value === 'daily' && Boolean(container.querySelector('input[type="time"]')));
  fireEvent.change(container.querySelector('input[type="time"]'), { target: { value: '08:15' } });
  check('ScheduleFields: daily time onChange updates value', container.querySelector('input[type="time"]').value === '08:15');

  fireEvent.change(select, { target: { value: 'once' } });
  const dateInput = container.querySelector('input[type="datetime-local"]');
  check('ScheduleFields: switching to once renders date input', Boolean(dateInput));
  fireEvent.change(dateInput, { target: { value: '2027-01-02T03:04' } });
  check('ScheduleFields: once date onChange updates value', container.querySelector('input[type="datetime-local"]').value === '2027-01-02T03:04');

  fireEvent.change(select, { target: { value: 'interval' } });
  const numInput = container.querySelector('input[type="number"]');
  check('ScheduleFields: switching to interval renders number input', Boolean(numInput));
  fireEvent.change(numInput, { target: { value: '12' } });
  check('ScheduleFields: interval onChange updates value', container.querySelector('input[type="number"]').value === '12');

  fireEvent.change(select, { target: { value: 'weekly' } });
  const days = container.querySelectorAll('.day-btn');
  check('ScheduleFields: switching to weekly renders 7 days and time input', days.length === 7 && Boolean(container.querySelector('input[type="time"]')));
  const activeBefore = [...days].map((b) => b.classList.contains('active'));
  fireEvent.click(days[1]); // Вт (2)
  fireEvent.click(days[0]); // Пн (1)
  const activeAfter = [...container.querySelectorAll('.day-btn')].map((b) => b.classList.contains('active'));
  check('ScheduleDaysField: day clicks toggle active state', activeBefore[0] === true && activeBefore[1] === false && activeAfter[0] === false && activeAfter[1] === true, JSON.stringify({ activeBefore, activeAfter }));
  fireEvent.change(container.querySelector('input[type="time"]'), { target: { value: '09:45' } });
  check('ScheduleFields: weekly time onChange updates value', container.querySelector('input[type="time"]').value === '09:45');
  cleanup();
  assert.equal(fails, 0, `${fails} checks failed`);
});
