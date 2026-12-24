import { test, expect } from '@playwright/test';

const TG_BASE = `http://127.0.0.1:${process.env.E2E_TG_PORT || 3999}`;
const PASSWORD = 'e2e-password-123';
const BOT_TOKEN = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';

test('admin smoke: first-run wizard -> login -> save settings -> webhook', async ({ page, request }) => {
  await request.post(`${TG_BASE}/reset`);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  // 1. First-run wizard: пароль, токен бота и код первого входа.
  await page.goto('/admin');
  await expect(page.locator('#setup-password')).toBeVisible();
  await page.fill('#setup-password', PASSWORD);
  await page.fill('#setup-password2', PASSWORD);
  await page.fill('#setup-token', BOT_TOKEN);
  await page.fill('#setup-code', '2468');
  await page.getByRole('button', { name: 'Complete setup' }).click();

  // Нет чатов -> админка сразу открывает системную вкладку (Bot & Access).
  await expect(page.getByText('Webhook and application URL')).toBeVisible();
  await expect(page.getByText('Webhook is not connected to this application')).toBeVisible();

  // 2. Выход и обычный вход по паролю.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#login-password')).toBeVisible();
  await page.fill('#login-password', PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Webhook and application URL')).toBeVisible();

  // 3. Сохранение настроек: appUrl -> PUT /api/admin/system -> применение вебхука.
  const appUrlInput = page.getByPlaceholder('https://my-bot.vercel.app');
  await appUrlInput.fill('https://e2e.example');
  const saveButton = page.locator('.topbar-save-btn');
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  await expect(page.getByText('Settings saved, webhook applied')).toBeVisible();
  await expect(page.getByText('Webhook is connected and points to this application')).toBeVisible();
  await expect(page.getByText('https://e2e.example/api/webhook')).toBeVisible();

  const stateAfterSave = await (await request.get(`${TG_BASE}/state`)).json();
  expect(stateAfterSave.webhookUrl).toBe('https://e2e.example/api/webhook');
  expect(stateAfterSave.secretToken).toBe('secret_12345678');
  expect(stateAfterSave.setWebhookCalls).toBeGreaterThanOrEqual(1);
  expect(stateAfterSave.commands.map((c) => c.language_code).sort()).toEqual(['', 'es', 'ru']);

  // 4. Ручное применение вебхука кнопкой "Apply webhook".
  await page.getByRole('button', { name: 'Apply webhook', exact: true }).click();
  await expect(page.getByText('Webhook applied', { exact: true })).toBeVisible();
  const stateAfterApply = await (await request.get(`${TG_BASE}/state`)).json();
  expect(stateAfterApply.setWebhookCalls).toBeGreaterThan(stateAfterSave.setWebhookCalls);

  expect(pageErrors).toEqual([]);
});
