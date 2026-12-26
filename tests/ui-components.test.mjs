import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const SetupScreen = (await import('../components/SetupScreen.js')).default;
const LoginScreen = (await import('../components/LoginScreen.js')).default;
const AdminAlerts = (await import('../components/admin/AdminAlerts.js')).default;
const AdminFallback = (await import('../components/admin/AdminFallback.js')).default;
const AdminToast = (await import('../components/admin/AdminToast.js')).default;
const WebhookStatus = (await import('../components/system/WebhookStatus.js')).default;
const CronCard = (await import('../components/system/CronCard.js')).default;
const AdCard = (await import('../components/ads/AdCard.js')).default;
const AdminApp = (await import('../components/AdminApp.js')).default;

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const render = (Component, props = {}) => renderToStaticMarkup(React.createElement(Component, props));

test('UI components smoke', async () => {
  let html = render(SetupScreen, { setupCodeConfigured: true, onDone: () => {}, onSwitchToLogin: () => {} });
  check('SetupScreen: configured form', html.includes('Первый запуск') && html.includes('В production код по умолчанию отключён') && !html.includes('Код первого входа не задан'));
  html = render(SetupScreen, { setupCodeConfigured: false, onDone: () => {}, onSwitchToLogin: () => {} });
  check('SetupScreen: missing code blocks submit', html.includes('Код первого входа не задан') && html.includes('disabled=""'));

  html = render(LoginScreen, { notice: 'Не авторизован.', onLoggedIn: () => {} });
  check('LoginScreen renders notice/form', html.includes('Не авторизован.') && html.includes('Пароль администратора'));

  html = render(AdminAlerts, {
    notices: ['Проблема'],
    onDismissNotices: () => {},
    chatData: { info: { active: false } },
    user: { global: true },
  });
  check('AdminAlerts renders both alerts', html.includes('Проблема') && html.includes('Бот сейчас не находится'));

  html = render(AdminFallback, { loading: true, chatsCount: 0, onOpenSystem: () => {} });
  check('AdminFallback loading', html.includes('Загрузка чата'));
  html = render(AdminFallback, { loading: false, chatsCount: 0, onOpenSystem: () => {} });
  check('AdminFallback no chats', html.includes('Бот пока не добавлен в чаты'));
  html = render(AdminFallback, { loading: false, chatsCount: 1, onOpenSystem: () => {} });
  check('AdminFallback choose chat', html.includes('Выберите чат'));

  html = render(AdminToast, { toast: null });
  check('AdminToast null', html === '');
  html = render(AdminToast, { toast: { kind: 'ok', message: 'Готово' } });
  check('AdminToast message', html.includes('toast-ok') && html.includes('Готово'));

  html = render(WebhookStatus, { webhook: null, bot: { botTokenSet: false } });
  check('WebhookStatus no token', html.includes('Токен бота не задан'));
  html = render(WebhookStatus, {
    webhook: { ok: true, connected: true, info: { url: 'https://x/api/webhook', pending_update_count: 1 }, hasSecret: false },
    bot: { botTokenSet: true },
  });
  check('WebhookStatus connected + no secret warning', html.includes('Вебхук подключён') && html.includes('не будет принимать запросы'));
  html = render(WebhookStatus, { webhook: { ok: false, reason: 'api_error', message: 'fail' }, bot: { botTokenSet: true } });
  check('WebhookStatus error', html.includes('fail'));

  html = render(CronCard, { initialCron: null, serverNow: Date.now(), appUrl: 'https://x' });
  check(
    'CronCard renders URL/status, X-Cron-Secret header and step-by-step instructions',
    html.includes('URL для cron') &&
      html.includes('Крон ещё не запускался') &&
      html.includes('X-Cron-Secret') &&
      html.includes('Пошаговая настройка в cron-job.org') &&
      html.includes('Advanced → Headers') &&
      html.includes('Test run') &&
      html.includes('Копировать имя') &&
      html.includes('Копировать секрет') &&
      !html.includes('устаревшим способом')
  );
  const legacyNow = Date.now();
  html = render(CronCard, {
    initialCron: { at: legacyNow, ok: true, runs: 3, sent: 0, failed: 0, skipped: 0, recovered: 0, recoveredTotal: 0, skippedTotal: 0, consecutiveSkipped: 0, alert: '', deleted: 0, locked: false, error: '', legacyAuth: true },
    serverNow: legacyNow,
    appUrl: 'https://x',
  });
  check('CronCard warns about legacy ?secret= query auth', html.includes('устаревшим способом') && html.includes('CRON_LEGACY_QUERY=0'), html.slice(0, 300));
  html = render(CronCard, {
    initialCron: { at: legacyNow, ok: true, runs: 4, sent: 0, failed: 0, skipped: 0, recovered: 0, recoveredTotal: 0, skippedTotal: 0, consecutiveSkipped: 0, alert: '', deleted: 0, locked: false, error: '', legacyAuth: false },
    serverNow: legacyNow,
    appUrl: 'https://x',
  });
  check('CronCard confirms header auth without warning', html.includes('авторизация: заголовок') && !html.includes('устаревшим способом'), html.slice(0, 300));

  html = render(AdCard, {
    ad: { id: 'a', name: 'Пост', text: 'Текст', enabled: false, retryCount: 5, lastError: 'bad', schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } },
    isBusy: false,
    onSend: () => {}, onToggle: () => {}, onEdit: () => {}, onRemove: () => {},
  });
  check('AdCard stopped after errors', html.includes('Остановлен после ошибок: 5') && html.includes('Повторить'));

  html = render(AdminApp);
  check('AdminApp initial spinner', html.includes('Проверка доступа'));

  console.log(fails ? `\n${fails} FAILED` : '\nALL UI COMPONENT TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
