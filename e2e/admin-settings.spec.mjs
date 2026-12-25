import { test, expect, request as apiRequest } from '@playwright/test';
import { t } from '../lib/i18n/index.js';
import {
  BOT_TOKEN,
  PASSWORD,
  controlTg,
  loginIfNeeded,
  tgBaseFor,
  tgState,
} from './helpers.mjs';

const SETTINGS_BASE = `http://127.0.0.1:${process.env.E2E_SETTINGS_PORT || 3103}`;

// Независимое сидирование: настройки сервера создаются через setup API, а не через UI-мастер.
test.beforeAll(async () => {
  const api = await apiRequest.newContext({ baseURL: SETTINGS_BASE });
  try {
    const res = await api.post('/api/setup/init', {
      data: {
        setupCode: '2468',
        password: PASSWORD,
        adminIds: '123456',
        botToken: BOT_TOKEN,
      },
    });
    if (!res.ok()) {
      const body = await res.text();
      throw new Error(`settings E2E seed failed: ${res.status()} ${body}`);
    }
  } finally {
    await api.dispose();
  }
});

test('admin settings: save applies webhook; fake API error shows toast with code, retry succeeds', async ({ page, request }, testInfo) => {
  const tgBase = tgBaseFor(testInfo);
  await controlTg(request, tgBase, { failSetWebhook: false });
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

test('admin settings: save with webhook failure shows warning toast and keeps settings saved', async ({ page, request }, testInfo) => {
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
