import { test, expect } from '@playwright/test';
import { t } from '../lib/i18n/index.js';
import {
  BOT_TOKEN,
  LOCALES,
  PASSWORD,
  controlTg,
  expiredSessionValue,
  loginIfNeeded,
  logoutIfNeeded,
  resetTg,
  switchLocale,
  tgBaseFor,
  tgState,
} from './helpers.mjs';

test.describe.configure({ mode: 'serial' });

test('admin smoke: wizard language switch EN/RU/ES persisted, wrong code localized, then setup succeeds', async ({ page, request }, testInfo) => {
  const tgBase = tgBaseFor(testInfo);
  await resetTg(request, tgBase);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  await page.goto('/admin');
  await expect(page.locator('#setup-password')).toBeVisible();

  // Переключение языка на экране мастера первого запуска + сохранение после reload.
  for (const locale of LOCALES) {
    await switchLocale(page, locale);
    await expect(page.locator('.login-title')).toHaveText(t(locale, 'setup.title'));
    await expect(page.getByRole('button', { name: t(locale, 'setup.form.submit') })).toBeVisible();
    await page.reload();
    await expect(page.locator('#setup-password')).toBeVisible();
    await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('.login-title')).toHaveText(t(locale, 'setup.title'));
  }

  // Неверный код первого входа: серверный код api.setup.invalidCode -> локализованная ошибка (EN).
  await page.fill('#setup-password', PASSWORD);
  await page.fill('#setup-password2', PASSWORD);
  await page.fill('#setup-token', BOT_TOKEN);
  await page.fill('#setup-code', '0000');
  await page.getByRole('button', { name: t('en', 'setup.form.submit') }).click();
  await expect(page.locator('.alert-error')).toHaveText(t('en', 'api.setup.invalidCode'));

  // Верный код: мастер завершается, бот проверен через фейковый getMe.
  await page.fill('#setup-code', '2468');
  await page.getByRole('button', { name: t('en', 'setup.form.submit') }).click();
  await expect(page.getByText('Webhook and application URL')).toBeVisible();
  await expect(page.getByText('@e2e_bot')).toBeVisible();
  await expect(page.getByText('Webhook is not connected to this application')).toBeVisible();
  const state = await tgState(request, tgBase);
  expect(state.getMeCalls).toBeGreaterThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

test('admin smoke: logout, localized wrong password, EN/RU/ES switch persisted on reload, then login', async ({ page }) => {
  await logoutIfNeeded(page);

  for (const locale of LOCALES) {
    await switchLocale(page, locale);
    await expect(page.getByRole('button', { name: t(locale, 'login.signIn') })).toBeVisible();
    await expect(page.locator('.login-form .field-label').first()).toHaveText(t(locale, 'login.passwordLabel'));

    // Выбор языка сохраняется после перезагрузки (localStorage + cookie asb_locale).
    await page.reload();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByRole('button', { name: t(locale, 'login.signIn') })).toBeVisible();

    // Неверный пароль: точка перевода — граница API, текст на выбранном языке.
    await page.fill('#login-password', 'wrong-password');
    await page.getByRole('button', { name: t(locale, 'login.signIn') }).click();
    await expect(page.locator('.alert-error')).toHaveText(t(locale, 'api.auth.wrongPassword'));
  }

  // Входим корректным паролем (после цикла активен EN).
  await page.fill('#login-password', PASSWORD);
  await page.getByRole('button', { name: t('en', 'login.signIn') }).click();
  await expect(page.getByText('Webhook and application URL')).toBeVisible();
});

test('admin smoke: save settings applies webhook; fake API error shows toast with code, retry succeeds', async ({ page, request }, testInfo) => {
  const tgBase = tgBaseFor(testInfo);
  await loginIfNeeded(page);
  await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText('EN');

  // Сохранение настроек: appUrl -> PUT /api/admin/system -> автоматическое применение вебхука.
  const appUrlInput = page.getByPlaceholder('https://my-bot.vercel.app');
  await appUrlInput.fill('https://e2e.example');
  const saveButton = page.locator('.topbar-save-btn');
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  await expect(page.locator('.toast')).toContainText(t('en', 'toast.savedWebhookApplied'));
  await expect(page.getByText(t('en', 'system.webhookStatus.connected'))).toBeVisible();
  await expect(page.getByText('https://e2e.example/api/webhook')).toBeVisible();

  const stateAfterSave = await tgState(request, tgBase);
  expect(stateAfterSave.webhookUrl).toBe('https://e2e.example/api/webhook');
  expect(stateAfterSave.secretToken).toBe('secret_12345678');
  expect(stateAfterSave.setWebhookCalls).toBeGreaterThanOrEqual(1);
  expect(stateAfterSave.commands.map((c) => c.language_code).sort()).toEqual(['', 'es', 'ru']);

  // Фейковый Telegram API возвращает ошибку: ответ API содержит код, toast — текст ошибки.
  await controlTg(request, tgBase, { failSetWebhook: true, failDescription: 'Bad Request: E2E_WEBHOOK_FAILED' });
  const applyButton = page.getByRole('button', { name: t('en', 'system.webhook.apply'), exact: true });
  const [failedResponse] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/admin/system/webhook') && r.request().method() === 'POST'),
    applyButton.click(),
  ]);
  const failedBody = await failedResponse.json();
  expect(failedResponse.status()).toBe(400);
  expect(failedBody.ok).toBe(false);
  expect(failedBody.code).toBe('api.webhook.apiError');
  expect(failedBody.error).toContain('E2E_WEBHOOK_FAILED');
  await expect(page.locator('.toast.toast-error')).toBeVisible();
  await expect(page.locator('.toast.toast-error')).toContainText('E2E_WEBHOOK_FAILED');
  await expect(page.locator('.toast.toast-error')).toContainText(t('en', 'api.webhook.apiError', { desc: '' }).trim());
  const failedState = await tgState(request, tgBase);
  expect(failedState.failedSetWebhookCalls).toBe(1);
  expect(failedState.webhookUrl).toBe('https://e2e.example/api/webhook');

  // Снимаем ошибку: повторное применение вебхука проходит успешно.
  await controlTg(request, tgBase, { failSetWebhook: false });
  const [okResponse] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/admin/system/webhook') && r.request().method() === 'POST'),
    applyButton.click(),
  ]);
  const okBody = await okResponse.json();
  expect(okResponse.status()).toBe(200);
  expect(okBody.ok).toBe(true);
  await expect(page.locator('.toast.toast-ok')).toHaveText(t('en', 'toast.webhookApplied'));
  const stateAfterRetry = await tgState(request, tgBase);
  expect(stateAfterRetry.setWebhookCalls).toBeGreaterThan(stateAfterSave.setWebhookCalls);
  expect(stateAfterRetry.failedSetWebhookCalls).toBe(1);
});

test('admin smoke: save with webhook failure shows warning toast and keeps settings saved', async ({ page, request }, testInfo) => {
  const tgBase = tgBaseFor(testInfo);
  await controlTg(request, tgBase, { failSetWebhook: true, failDescription: 'Bad Request: E2E_SAVE_WEBHOOK_FAILED' });
  try {
    await loginIfNeeded(page);

    const appUrlInput = page.getByPlaceholder('https://my-bot.vercel.app');
    await appUrlInput.fill('https://e2e-save-fail.example');
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/admin/system') && r.request().method() === 'PUT'),
      page.locator('.topbar-save-btn').click(),
    ]);
    const body = await response.json();
    expect(response.status()).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.system.appUrl).toBe('https://e2e-save-fail.example');
    expect(body.webhookResult?.ok).toBe(false);
    expect(body.webhookResult?.message).toContain('E2E_SAVE_WEBHOOK_FAILED');

    const toast = page.locator('.toast.toast-error');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(t('en', 'toast.savedWebhookFailed', { message: '' }).trim());
    await expect(toast).toContainText('E2E_SAVE_WEBHOOK_FAILED');
    await expect(toast).toContainText('Bad Request: E2E_SAVE_WEBHOOK_FAILED');
    await expect(page.locator('.topbar-save-btn')).toHaveText(t('en', 'topbar.saved'));
  } finally {
    await controlTg(request, tgBase, { failSetWebhook: false });
  }
});

test('admin smoke: revoked and expired session redirect to login and /api/auth/me returns 401', async ({ page, context }) => {
  await loginIfNeeded(page);
  const cookie = (await context.cookies()).find((item) => item.name === 'asb_session');
  expect(cookie).toBeTruthy();
  const origin = new URL(page.url()).origin;

  // Logout отзывает sid; возвращаем старую cookie — сервер должен её отклонить.
  await page.getByRole('button', { name: t('en', 'sidebar.logout') }).click();
  await expect(page.locator('#login-password')).toBeVisible();
  await context.addCookies([cookie]);
  await page.goto('/admin');
  await expect(page.locator('#login-password')).toBeVisible();
  let me = await page.request.get('/api/auth/me');
  expect(me.status()).toBe(401);
  expect((await me.json()).code).toBe('api.unauthorized');

  // Подписанная, но истёкшая cookie: подпись валидна, exp в прошлом -> 401 и экран входа.
  await context.addCookies([{
    name: 'asb_session',
    value: await expiredSessionValue(),
    url: origin,
    httpOnly: true,
    sameSite: 'Lax',
  }]);
  await page.goto('/admin');
  await expect(page.locator('#login-password')).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveCount(0);
  me = await page.request.get('/api/auth/me');
  expect(me.status()).toBe(401);
  expect((await me.json()).code).toBe('api.unauthorized');
});

test('admin smoke: 429 after 10 failed logins is localized and blocks correct password', async ({ page }) => {
  // Уникальный IP, чтобы лимит не пересекался с другими тестами и не зависел от порядка.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': '10.99.0.1' });
  await logoutIfNeeded(page);

  for (let attempt = 1; attempt <= 10; attempt++) {
    await page.fill('#login-password', `wrong-password-${attempt}`);
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST'),
      page.getByRole('button', { name: t('en', 'login.signIn') }).click(),
    ]);
    expect(resp.status()).toBe(401);
    const body = await resp.json();
    expect(body.code).toBe('api.auth.wrongPassword');
  }

  // 11-я попытка отклоняется по лимиту даже с верным паролем.
  await page.fill('#login-password', PASSWORD);
  const [lockedResp] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST'),
    page.getByRole('button', { name: t('en', 'login.signIn') }).click(),
  ]);
  const lockedBody = await lockedResp.json();
  expect(lockedResp.status()).toBe(429);
  expect(lockedBody.code).toBe('api.auth.tooManyFails');
  await expect(page.locator('.alert-error')).toHaveText(t('en', 'api.auth.tooManyFails'));
});
