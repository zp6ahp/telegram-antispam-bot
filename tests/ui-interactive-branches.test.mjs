import test, { afterEach } from 'node:test';
import { React, render, screen, fireEvent, waitFor, cleanup, act, createChecker, jsonRes } from './ui-interactive-helpers.mjs';
import LoginScreen from '../components/LoginScreen.js';
import FormattedTextEditor from '../components/ads/FormattedTextEditor.js';
import { t } from '../lib/i18n/index.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();
const tr = (key, vars) => t('ru', key, vars);

test('LoginScreen error branches: server message, fallback and network error', async () => {
  const origFetch = globalThis.fetch;
  try {
    // Сервер вернул data.error -> показываем его.
    globalThis.fetch = async () => jsonRes({ ok: false, error: 'Custom server error' }, false, 401);
    render(React.createElement(LoginScreen, { onLoggedIn: () => {}, notice: '' }));
    fireEvent.change(screen.getByLabelText(tr('login.passwordLabel')), { target: { value: 'password123' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: tr('login.signIn') })); });
    await waitFor(() => check('LoginScreen: server error shown', screen.getByText('Custom server error')));
    cleanup();

    // Сервер вернул ошибку без текста -> fallback login.failed.
    globalThis.fetch = async () => jsonRes({ ok: false }, false, 500);
    render(React.createElement(LoginScreen, { onLoggedIn: () => {}, notice: '' }));
    fireEvent.change(screen.getByLabelText(tr('login.passwordLabel')), { target: { value: 'password123' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: tr('login.signIn') })); });
    await waitFor(() => check('LoginScreen: fallback error shown', Boolean(screen.getByText(tr('login.failed')))));
    cleanup();

    // Сетевая ошибка -> common.networkError.
    globalThis.fetch = async () => { throw new Error('network down'); };
    render(React.createElement(LoginScreen, { onLoggedIn: () => {}, notice: '' }));
    fireEvent.change(screen.getByLabelText(tr('login.passwordLabel')), { target: { value: 'password123' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: tr('login.signIn') })); });
    await waitFor(() => check('LoginScreen: network error shown', Boolean(screen.getByText(tr('common.networkError')))));
    cleanup();
  } finally {
    globalThis.fetch = origFetch;
  }
  assertDone();
});

test('FormattedTextEditor branches: existing/around link and optional onError', async () => {
  const origPrompt = window.prompt;
  try {
    let promptCalls = 0;
    let changed = null;
    window.prompt = () => { promptCalls++; return 'https://ignored.example'; };

    // Выделена уже готовая ссылка целиком -> prompt не вызывается (isExisting=true).
    const existing = '<a href="https://old.example">site</a>';
    render(React.createElement(FormattedTextEditor, { value: existing, onChange: (v) => { changed = v; } }));
    const ta = screen.getByRole('textbox');
    ta.setSelectionRange(0, existing.length);
    fireEvent.click(screen.getByRole('button', { name: tr('ads.editor.link.aria') }));
    await waitFor(() => check('FormattedTextEditor: existing link skips prompt', promptCalls === 0 && changed === 'site', JSON.stringify({ promptCalls, changed })));
    cleanup();

    // Выделен только текст внутри <a>...</a> -> aroundLink=true, prompt не вызывается.
    promptCalls = 0;
    changed = null;
    render(React.createElement(FormattedTextEditor, { value: existing, onChange: (v) => { changed = v; } }));
    const ta2 = screen.getByRole('textbox');
    const start = existing.indexOf('site');
    ta2.setSelectionRange(start, start + 4);
    fireEvent.click(screen.getByRole('button', { name: tr('ads.editor.link.aria') }));
    await waitFor(() => check('FormattedTextEditor: around link skips prompt', promptCalls === 0 && changed === 'site', JSON.stringify({ promptCalls, changed })));
    cleanup();

    // Невалидный URL без onError -> не должно бросать, onChange не вызывается.
    promptCalls = 0;
    changed = null;
    window.prompt = () => { promptCalls++; return 'ftp://bad'; };
    render(React.createElement(FormattedTextEditor, { value: 'site', onChange: (v) => { changed = v; } }));
    const ta3 = screen.getByRole('textbox');
    ta3.setSelectionRange(0, 4);
    fireEvent.click(screen.getByRole('button', { name: tr('ads.editor.link.aria') }));
    await waitFor(() => check('FormattedTextEditor: invalid link without onError is safe', promptCalls === 1 && changed === null, JSON.stringify({ promptCalls, changed })));
    cleanup();
  } finally {
    window.prompt = origPrompt;
  }
  assertDone();
});
