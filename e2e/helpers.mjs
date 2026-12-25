import { expect } from '@playwright/test';
import { t } from '../lib/i18n/index.js';

export const LOCALES = ['ru', 'es', 'en'];
export const PASSWORD = 'e2e-password-123';
export const BOT_TOKEN = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
export const E2E_SESSION_SECRET = 'e2e-session-secret-fixed';

/** Базовый URL фейкового Telegram API для проекта Playwright. */
export function tgBaseFor(testInfo) {
  const name = testInfo?.project?.name || 'chromium';
  if (name === 'chromium-settings') {
    return `http://127.0.0.1:${process.env.E2E_TG_SETTINGS_PORT || 3996}`;
  }
  if (name === 'webkit-mobile') {
    return `http://127.0.0.1:${process.env.E2E_TG_WEBKIT_PORT || 3997}`;
  }
  if (name === 'mobile-chromium') {
    return `http://127.0.0.1:${process.env.E2E_TG_MOBILE_PORT || 3998}`;
  }
  return `http://127.0.0.1:${process.env.E2E_TG_PORT || 3999}`;
}

/** Переключает язык через компактный дропдаун и проверяет код/aria в шапке. */
export async function switchLocale(page, locale) {
  await page.locator('.lang-trigger').first().click();
  await page
    .getByRole('option')
    .filter({ has: page.locator('.lang-option-name', { hasText: locale.toUpperCase() }) })
    .click();
  await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

/** Подписанная cookie с истёкшим exp (сервер E2E использует тот же SESSION_SECRET). */
export async function expiredSessionValue(secret = E2E_SESSION_SECRET) {
  const prev = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = secret;
  try {
    const { hmac } = await import('../lib/auth/session-token.js');
    const payload = {
      uid: 0, name: 'Admin', via: 'password', av: 1,
      sid: 'e2e-expired-sid', exp: Date.now() - 60000,
    };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${hmac(body)}`;
  } finally {
    if (prev === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prev;
  }
}

/** Выходит на экран входа, если сессия активна, и логинится паролем при необходимости. */
export async function loginIfNeeded(page, password = PASSWORD) {
  await page.goto('/admin');
  await page.waitForSelector('#login-password, .app-shell');
  if (await page.getByRole('button', { name: t('en', 'sidebar.logout') }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: t('en', 'sidebar.logout') }).click();
    await expect(page.locator('#login-password')).toBeVisible();
  }
  if (await page.locator('#login-password').isVisible().catch(() => false)) {
    await page.fill('#login-password', password);
    await page.getByRole('button', { name: t('en', 'login.signIn') }).click();
  }
  await expect(page.getByText('Webhook and application URL')).toBeVisible();
}

export async function logoutIfNeeded(page) {
  await page.goto('/admin');
  await page.waitForSelector('#login-password, .app-shell');
  if (await page.getByRole('button', { name: t('en', 'sidebar.logout') }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: t('en', 'sidebar.logout') }).click();
  }
  await expect(page.locator('#login-password')).toBeVisible();
}

export const resetTg = (request, tgBase) => request.post(`${tgBase}/reset`);
export const controlTg = (request, tgBase, data) => request.post(`${tgBase}/control`, { data });
export const tgState = async (request, tgBase) => (await request.get(`${tgBase}/state`)).json();
