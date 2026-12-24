import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  React, render, screen, fireEvent, waitFor, cleanup, act, createChecker,
} from './ui-interactive-helpers.mjs';
import { t } from '../lib/i18n/index.js';
import I18nProvider, { useI18n } from '../components/i18n/I18nProvider.js';
import LanguageSwitcher from '../components/i18n/LanguageSwitcher.js';
import LoginScreen from '../components/LoginScreen.js';
import LogsTab from '../components/LogsTab.js';
import { initOnce, resetInitOnce } from '../components/admin/initOnce.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('i18n interactive: UI rendering, compact language switcher and persistence', async () => {
  // --- initOnce(t): ошибка сети локализована переданным t ---
  resetInitOnce();
  const origFetch2 = globalThis.fetch;
  const origTelegram = window.Telegram;
  try {
    window.Telegram = { WebApp: { initData: 'q=1', ready: () => {}, expand: () => {} } };
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    const resEs = await initOnce((key) => t('es', key));
    check('initOnce: localized network error', /Error de red/.test(resEs.authError), resEs.authError);
  } finally {
    globalThis.fetch = origFetch2;
    window.Telegram = origTelegram;
    resetInitOnce();
  }

  // --- React: провайдер, переключатель, английский/испанский рендер ---
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';

  let html = render(
    React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LoginScreen, { notice: '', onLoggedIn: () => {} }))
  );
  check(
    'UI en: LoginScreen shows English',
    html.container.innerHTML.includes('Administrator password') &&
      html.container.innerHTML.includes('Sign in') &&
      html.container.innerHTML.includes('Install app') &&
      !html.container.innerHTML.includes('Пароль администратора')
  );

  html = render(
    React.createElement(I18nProvider, { initialLocale: 'es' }, React.createElement(LoginScreen, { notice: '', onLoggedIn: () => {} }))
  );
  check('UI es: LoginScreen shows Spanish', html.container.innerHTML.includes('Contraseña del administrador') && html.container.innerHTML.includes('Entrar'));

  cleanup();
  const logsProps = {
    logs: [{ t: Date.UTC(2026, 0, 1, 10, 0), type: 'delete', userName: 'Alice', userId: 7, reason: 'spam', filter: 'links', minutes: 5, count: 1, max: 3, by: 'bot', error: 'oops' }],
    onRefresh: () => {},
    loading: false,
  };
  html = render(
    React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LogsTab, logsProps))
  );
  check(
    'UI en: LogsTab localized labels/meta',
    html.container.innerHTML.includes('Action log') &&
      html.container.innerHTML.includes('Message deleted') &&
      html.container.innerHTML.includes('Filter: Links') &&
      html.container.innerHTML.includes('Mute: 5 min') &&
      html.container.innerHTML.includes('Warnings: 1/3') &&
      html.container.innerHTML.includes('Moderator: bot')
  );

  // компактный переключатель языка: кнопка с кратким кодом + выпадающий список
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  function LocaleProbe() {
    const { locale, t: tt } = useI18n();
    return React.createElement('div', null,
      React.createElement(LanguageSwitcher),
      React.createElement('span', { 'data-testid': 'locale' }, locale),
      React.createElement('span', { 'data-testid': 'save' }, tt('common.save'))
    );
  }
  html = render(React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(LocaleProbe)));
  const trigger = screen.getByRole('button', { name: /Select interface language/ });
  check(
    'LanguageSwitcher: compact trigger with short code, menu closed initially',
    trigger.textContent.includes('EN') &&
      trigger.getAttribute('aria-haspopup') === 'listbox' &&
      trigger.getAttribute('aria-expanded') === 'false' &&
      !screen.queryByRole('listbox') &&
      !screen.queryByRole('option')
  );
  fireEvent.click(trigger);
  const listbox = screen.getByRole('listbox');
  const options = screen.getAllByRole('option');
  check(
    'LanguageSwitcher: opens dropdown list with three options under trigger',
    Boolean(listbox) &&
      options.length === 3 &&
      options.map((o) => o.querySelector('.lang-option-name').textContent).join('|') === 'EN|ES|RU' &&
      options[0].getAttribute('aria-selected') === 'true' &&
      options[1].getAttribute('aria-label') === 'Español' &&
      options[2].getAttribute('aria-label') === 'Русский' &&
      trigger.getAttribute('aria-expanded') === 'true'
  );
  fireEvent.click(options[1]); // Español (EN, ES, RU)
  await act(async () => {});
  check(
    'I18nProvider: switching locale persists cookie/localStorage and re-renders',
    screen.getByTestId('save').textContent === 'Guardar' &&
      screen.getByTestId('locale').textContent === 'es' &&
      screen.getByRole('button', { name: /Elegir idioma de la interfaz/ }).textContent.includes('ES') &&
      window.localStorage.getItem('asb_locale') === 'es' &&
      document.cookie.includes('asb_locale=es') &&
      document.documentElement.lang === 'es' &&
      !screen.queryByRole('listbox'),
    JSON.stringify({ save: screen.getByTestId('save').textContent, ls: window.localStorage.getItem('asb_locale'), cookie: document.cookie, lang: document.documentElement.lang })
  );
  // переключение обратно на English и закрытие по Escape/клику снаружи
  fireEvent.click(screen.getByRole('button', { name: /Elegir idioma de la interfaz/ }));
  fireEvent.click(screen.getByRole('option', { name: 'English' }));
  fireEvent.click(screen.getByRole('button', { name: /Select interface language/ }));
  check('LanguageSwitcher: menu opens again', Boolean(screen.queryByRole('listbox')));
  fireEvent.keyDown(document, { key: 'Escape' });
  check('LanguageSwitcher: Escape closes menu', !screen.queryByRole('listbox'));
  fireEvent.click(screen.getByRole('button', { name: /Select interface language/ }));
  fireEvent.mouseDown(document.body);
  check('LanguageSwitcher: outside click closes menu', !screen.queryByRole('listbox'));
  check(
    'LanguageSwitcher: switching back to English works',
    screen.getByTestId('save').textContent === 'Save' && screen.getByTestId('locale').textContent === 'en'
  );

  // локаль из localStorage читается эффектом при монтировании (без initialLocale)
  cleanup();
  window.localStorage.setItem('asb_locale', 'es');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  html = render(React.createElement(I18nProvider, null, React.createElement(LocaleProbe)));
  await waitFor(() => assert.equal(screen.getByTestId('locale').textContent, 'es'));
  check('I18nProvider: reads localStorage locale', screen.getByTestId('save').textContent === 'Guardar');

  // локаль из cookie, если localStorage пуст
  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=ru; path=/';
  html = render(React.createElement(I18nProvider, null, React.createElement(LocaleProbe)));
  await waitFor(() => assert.equal(screen.getByTestId('locale').textContent, 'ru'));
  check('I18nProvider: reads cookie locale', screen.getByTestId('save').textContent === 'Сохранить');

  cleanup();
  window.localStorage.removeItem('asb_locale');
  document.cookie = 'asb_locale=; max-age=0; path=/';
  // невалидная локаль игнорируется
  function BadLocale() {
    const { locale, setLocale, t: tt } = useI18n();
    return React.createElement('div', null,
      React.createElement('button', { onClick: () => setLocale('de') }, 'bad'),
      React.createElement('span', { 'data-testid': 'bad-locale' }, locale),
      React.createElement('span', null, tt('common.save'))
    );
  }
  html = render(React.createElement(I18nProvider, { initialLocale: 'en' }, React.createElement(BadLocale)));
  fireEvent.click(screen.getByText('bad'));
  check('I18nProvider: invalid locale ignored', screen.getByTestId('bad-locale').textContent === 'en');

  cleanup();
  assertDone();
});
