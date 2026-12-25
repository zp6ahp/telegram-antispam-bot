import { test, expect } from '@playwright/test';
import { t } from '../lib/i18n/index.js';

const TG_BASE = `http://127.0.0.1:${process.env.E2E_TG_MOBILE_PORT || 3998}`;
const PASSWORD = 'e2e-mobile-password-123';
const BOT_TOKEN = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
const LOCALES = ['ru', 'es', 'en'];

async function switchLocale(page, locale) {
  await page.locator('.lang-trigger').first().click();
  await page
    .getByRole('option')
    .filter({ has: page.locator('.lang-option-name', { hasText: locale.toUpperCase() }) })
    .click();
  await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

test('admin mobile: wizard inputs 16px (no iOS zoom), sticky topbar, visible buttons, language switch and save', async ({ page, request }) => {
  await request.post(`${TG_BASE}/reset`);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  await page.goto('/admin');
  await expect(page.locator('#setup-password')).toBeVisible();

  // Переключатель языка доступен и на экране мастера в мобильном вьюпорте.
  await switchLocale(page, 'ru');
  await expect(page.getByRole('button', { name: t('ru', 'setup.form.submit') })).toBeVisible();
  await switchLocale(page, 'en');
  await expect(page.getByRole('button', { name: t('en', 'setup.form.submit') })).toBeVisible();

  // Мобильный вьюпорт: поля мастера не меньше 16px — iOS Safari не зумит при фокусе.
  const setupFontSizes = await page.evaluate(() => ({
    password: getComputedStyle(document.querySelector('#setup-password')).fontSize,
    code: getComputedStyle(document.querySelector('#setup-code')).fontSize,
    token: getComputedStyle(document.querySelector('#setup-token')).fontSize,
  }));
  expect(setupFontSizes).toEqual({ password: '16px', code: '16px', token: '16px' });

  await page.fill('#setup-password', PASSWORD);
  await page.fill('#setup-password2', PASSWORD);
  await page.fill('#setup-token', BOT_TOKEN);
  await page.fill('#setup-code', '2468');
  const setupSubmit = page.getByRole('button', { name: t('en', 'setup.form.submit') });
  await expect(setupSubmit).toBeVisible();
  const setupBox = await setupSubmit.boundingBox();
  expect(setupBox.width).toBeGreaterThan(100);
  await setupSubmit.click();
  await expect(page.getByText('Webhook and application URL')).toBeVisible();

  // Мобильная шапка: sticky, кнопки Save/Reset не скрыты и находятся в пределах экрана.
  const header = page.locator('.head-wrap');
  await expect(header).toHaveCSS('position', 'sticky');
  const saveButton = page.locator('.topbar-save-btn');
  const resetButton = page.locator('.topbar-reset-btn');
  await expect(saveButton).toBeVisible();
  await expect(resetButton).toBeVisible();
  const viewport = page.viewportSize();
  const saveBox = await saveButton.boundingBox();
  const resetBox = await resetButton.boundingBox();
  expect(saveBox.x).toBeGreaterThanOrEqual(0);
  expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(resetBox.x).toBeGreaterThanOrEqual(0);
  expect(resetBox.x + resetBox.width).toBeLessThanOrEqual(viewport.width + 1);
  await expect(saveButton).toHaveText(t('en', 'topbar.saved'));

  // Кнопка мобильного меню открывает сайдбар; фон закрывает его.
  const menuButton = page.locator('.mobile-menu');
  await expect(menuButton).toBeVisible();
  await menuButton.click();
  await expect(page.locator('.sidebar')).toHaveClass(/open/);
  await page.locator('.sidebar-backdrop').click();
  await expect(page.locator('.sidebar')).not.toHaveClass(/open/);

  // Поля на мобильном тоже 16px; горизонтальной прокрутки нет.
  const appUrlInput = page.getByPlaceholder('https://my-bot.vercel.app');
  await expect(appUrlInput).toBeVisible();
  expect(await appUrlInput.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(noOverflow).toBe(true);

  // Прокрутка вниз: sticky-шапка остаётся у верхнего края.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(150);
  const headerTop = await header.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(headerTop)).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollTo(0, 0));

  // Переключение EN/RU/ES на мобильном и сохранение выбора после reload.
  for (const locale of LOCALES) {
    await switchLocale(page, locale);
    await expect(saveButton).toHaveText(t(locale, 'topbar.saved'));
    await page.reload();
    await expect(page.locator('.lang-trigger .lang-code').first()).toHaveText(locale.toUpperCase());
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('.topbar-save-btn')).toHaveText(t(locale, 'topbar.saved'));
  }

  // Сохранение настроек и применение вебхука на мобильном.
  await page.getByPlaceholder('https://my-bot.vercel.app').fill('https://mobile.example');
  const mobileSave = page.locator('.topbar-save-btn');
  await expect(mobileSave).toBeEnabled();
  await mobileSave.click();
  await expect(page.locator('.toast')).toContainText(t('en', 'toast.savedWebhookApplied'));
  await expect(page.getByText(t('en', 'system.webhookStatus.connected'))).toBeVisible();
  const state = await (await request.get(`${TG_BASE}/state`)).json();
  expect(state.webhookUrl).toBe('https://mobile.example/api/webhook');
  expect(pageErrors).toEqual([]);
});
