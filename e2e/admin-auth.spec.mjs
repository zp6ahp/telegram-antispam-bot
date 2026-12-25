import { test, expect } from '@playwright/test';
import { t } from '../lib/i18n/index.js';
import {
  BOT_TOKEN,
  LOCALES,
  PASSWORD,
  expiredSessionValue,
  logoutIfNeeded,
  resetTg,
  switchLocale,
  tgBaseFor,
  tgState,
} from './helpers.mjs';

test.describe.configure({ mode: 'serial' });

test('admin auth: wizard language switch EN/RU/ES persisted, wrong code localized, then setup succeeds', async ({ page, request }, testInfo) => {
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

test('admin auth: logout, localized wrong password, EN/RU/ES switch persisted on reload, then login', async ({ page }) => {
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

test('admin auth: revoked and expired session redirect to login and /api/auth/me returns 401', async ({ page, context }) => {
  await page.goto('/admin');
  await page.waitForSelector('#login-password, .app-shell');
  if (await page.locator('#login-password').isVisible().catch(() => false)) {
    await page.fill('#login-password', PASSWORD);
    await page.getByRole('button', { name: t('en', 'login.signIn') }).click();
  }
  await expect(page.getByText('Webhook and application URL')).toBeVisible();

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

test('admin auth: 429 after 10 failed logins is localized and blocks correct password', async ({ page }) => {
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
