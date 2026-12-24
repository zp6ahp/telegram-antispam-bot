import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  React, render, screen, fireEvent, waitFor, cleanup, act, renderHook, createChecker, jsonRes,
} from './ui-interactive-helpers.mjs';
import AdCard from '../components/ads/AdCard.js';
import AdsTab from '../components/ads/AdsTab.js';
import FormattedTextEditor from '../components/ads/FormattedTextEditor.js';
import AdEditor from '../components/ads/AdEditor.js';
import ScheduleFields, { ScheduleDaysField } from '../components/ads/ScheduleFields.js';
import { makeDraft } from '../components/ads/adsSerialize.js';
import useAdActions from '../components/ads/useAdActions.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('AdCard: actions, unfinished send and force reset', async () => {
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
  assertDone();
});

test('AdsTab: create, toggle, send, edit, delete', async () => {
  const origFetch = globalThis.fetch;
  const origConfirm = window.confirm;
  const origScroll = window.scrollTo;
  window.confirm = () => true;
  window.scrollTo = () => {};
  try {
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
  } finally {
    globalThis.fetch = origFetch;
    window.confirm = origConfirm;
    window.scrollTo = origScroll;
  }
  assertDone();
});

test('FormattedTextEditor and AdEditor', async () => {
  const origPrompt = window.prompt;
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
  } finally {
    window.prompt = origPrompt;
  }
  assertDone();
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
  assertDone();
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
  assertDone();
});
