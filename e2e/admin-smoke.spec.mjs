import { test, expect } from '@playwright/test';
import { t } from '../lib/i18n/index.js';

const TG_BASE = `http://127.0.0.1:${process.env.E2E_TG_PORT || 3999}`;
const PASSWORD = 'e2e-password-123';
const BOT_TOKEN = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
const LOCALES = ['ru', 'es', 'en'];

test.describe.configure({ mode: 'serial' });

/** Переключает язык через компактный дропдаун и проверяет код/aria в шапке. */
async function switchLocale(page, locale) {
  await page.locator('.lang-trigger').first().click();
  await page
    .getByRole('option')
    .filter({ has: page.locator('.lang-option-name', { hasText: locale.toUpperCase() }) })
    .click();
  await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

test('admin smoke: wizard wrong code is localized, then setup succeeds', async ({ page, request }) => {
  await request.post(`${TG_BASE}/reset`);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  await page.goto('/admin');
  await expect(page.locator('#setup-password')).toBeVisible();

  // Неверный код первого входа: серверный код api.setup.invalidCode -> локализованная ошибка.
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
  const state = await (await request.get(`${TG_BASE}/state`)).json();
  expect(state.getMeCalls).toBeGreaterThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

test('admin smoke: logout, localized wrong password, EN/RU/ES switch persisted on reload, then login', async ({ page }) => {
  await page.goto('/admin');
  // Новый контекст Playwright не хранит cookie, но если сессия есть — выходим на экран входа.
  await page.waitForSelector('#login-password, .app-shell');
  if (await page.getByRole('button', { name: t('en', 'sidebar.logout') }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: t('en', 'sidebar.logout') }).click();
  }
  await expect(page.locator('#login-password')).toBeVisible();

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

test('admin smoke: save settings applies webhook; fake API error shows toast with code, retry succeeds', async ({ page, request }) => {
  await page.goto('/admin');
  await page.waitForSelector('#login-password, .app-shell');
  // Контекст нового теста чистый: входим паролем, затем проверяем сохранение и вебхук.
  if (await page.locator('#login-password').isVisible().catch(() => false)) {
    await page.fill('#login-password', PASSWORD);
    await page.getByRole('button', { name: t('en', 'login.signIn') }).click();
  }
  await expect(page.getByText('Webhook and application URL')).toBeVisible();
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

  const stateAfterSave = await (await request.get(`${TG_BASE}/state`)).json();
  expect(stateAfterSave.webhookUrl).toBe('https://e2e.example/api/webhook');
  expect(stateAfterSave.secretToken).toBe('secret_12345678');
  expect(stateAfterSave.setWebhookCalls).toBeGreaterThanOrEqual(1);
  expect(stateAfterSave.commands.map((c) => c.language_code).sort()).toEqual(['', 'es', 'ru']);

  // Фейковый Telegram API возвращает ошибку: ответ API содержит код, toast — текст ошибки.
  await request.post(`${TG_BASE}/control`, {
    data: { failSetWebhook: true, failDescription: 'Bad Request: E2E_WEBHOOK_FAILED' },
  });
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
  const failedState = await (await request.get(`${TG_BASE}/state`)).json();
  expect(failedState.failedSetWebhookCalls).toBe(1);
  expect(failedState.webhookUrl).toBe('https://e2e.example/api/webhook');

  // Снимаем ошибку: повторное применение вебхука проходит успешно.
  await request.post(`${TG_BASE}/control`, { data: { failSetWebhook: false } });
  const [okResponse] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/admin/system/webhook') && r.request().method() === 'POST'),
    applyButton.click(),
  ]);
  const okBody = await okResponse.json();
  expect(okResponse.status()).toBe(200);
  expect(okBody.ok).toBe(true);
  await expect(page.locator('.toast.toast-ok')).toHaveText(t('en', 'toast.webhookApplied'));
  const stateAfterRetry = await (await request.get(`${TG_BASE}/state`)).json();
  expect(stateAfterRetry.setWebhookCalls).toBeGreaterThan(stateAfterSave.setWebhookCalls);
  expect(stateAfterRetry.failedSetWebhookCalls).toBe(1);
});
