import { defineConfig, devices } from '@playwright/test';

const DESKTOP_PORT = Number(process.env.E2E_PORT || 3100);
const MOBILE_PORT = Number(process.env.E2E_MOBILE_PORT || 3101);
const WEBKIT_PORT = Number(process.env.E2E_WEBKIT_PORT || 3102);
const SETTINGS_PORT = Number(process.env.E2E_SETTINGS_PORT || 3103);
const TG_DESKTOP_PORT = Number(process.env.E2E_TG_PORT || 3999);
const TG_MOBILE_PORT = Number(process.env.E2E_TG_MOBILE_PORT || 3998);
const TG_WEBKIT_PORT = Number(process.env.E2E_TG_WEBKIT_PORT || 3997);
const TG_SETTINGS_PORT = Number(process.env.E2E_TG_SETTINGS_PORT || 3996);
const channel = process.env.PLAYWRIGHT_CHANNEL || '';

// Явно перекрываем .env.local и внешние переменные: E2E работает только с памятью процесса
// и фейковым Telegram API, не трогая реальный Upstash и прод-бота.
const serverEnv = (tgPort) => ({
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  ASB_DEFAULT_LOCALE: 'en',
  FIRST_RUN_PASSWORD: '2468',
  SETUP_SECRET: 'setup_12345678',
  BOT_TOKEN: '',
  TELEGRAM_BOT_TOKEN: '',
  APP_URL: '',
  NEXT_PUBLIC_APP_URL: '',
  VERCEL_URL: '',
  VERCEL_PROJECT_PRODUCTION_URL: '',
  ADMIN_IDS: '',
  ADMIN_ID: '',
  ADMIN_PASSWORD: '',
  TELEGRAM_WEBHOOK_SECRET: 'secret_12345678',
  SESSION_SECRET: 'e2e-session-secret-fixed',
  ASB_INSECURE_COOKIES: '1',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  KV_REST_API_URL: '',
  KV_REST_API_TOKEN: '',
  TELEGRAM_API_ROOT: `http://127.0.0.1:${tgPort}`,
  E2E_TG_PORT: String(tgPort),
});

const tgServer = (port) => ({
  command: 'node e2e/fake-telegram-server.mjs',
  url: `http://127.0.0.1:${port}/health`,
  reuseExistingServer: !process.env.CI,
  timeout: 30000,
  env: { E2E_TG_PORT: String(port) },
});

const nextServer = (port, tgPort) => ({
  command: `npx next start -p ${port}`,
  url: `http://127.0.0.1:${port}/api/webhook`,
  reuseExistingServer: !process.env.CI,
  timeout: 120000,
  env: serverEnv(tgPort),
});

const browserUse = {
  trace: 'retain-on-failure',
  video: 'off',
};

const chromiumUse = {
  ...browserUse,
  ...(channel ? { channel } : {}),
};

export default defineConfig({
  testDir: './e2e',
  timeout: 90000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  projects: [
    {
      name: 'chromium',
      testMatch: /admin-auth\.spec\.mjs|security-a11y\.spec\.mjs/,
      use: {
        ...devices['Desktop Chrome'],
        ...chromiumUse,
        baseURL: `http://127.0.0.1:${DESKTOP_PORT}`,
      },
    },
    {
      name: 'chromium-settings',
      testMatch: /admin-settings\.spec\.mjs/,
      use: {
        ...devices['Desktop Chrome'],
        ...chromiumUse,
        baseURL: `http://127.0.0.1:${SETTINGS_PORT}`,
      },
    },
    {
      name: 'mobile-chromium',
      testMatch: /admin-mobile\.spec\.mjs/,
      use: {
        ...devices['Pixel 7'],
        ...chromiumUse,
        baseURL: `http://127.0.0.1:${MOBILE_PORT}`,
      },
    },
    {
      name: 'webkit-mobile',
      testMatch: /admin-mobile\.spec\.mjs/,
      use: {
        ...devices['iPhone 13'],
        ...browserUse,
        baseURL: `http://127.0.0.1:${WEBKIT_PORT}`,
      },
    },
  ],
  webServer: [
    tgServer(TG_DESKTOP_PORT),
    nextServer(DESKTOP_PORT, TG_DESKTOP_PORT),
    tgServer(TG_MOBILE_PORT),
    nextServer(MOBILE_PORT, TG_MOBILE_PORT),
    tgServer(TG_WEBKIT_PORT),
    nextServer(WEBKIT_PORT, TG_WEBKIT_PORT),
    tgServer(TG_SETTINGS_PORT),
    nextServer(SETTINGS_PORT, TG_SETTINGS_PORT),
  ],
});
