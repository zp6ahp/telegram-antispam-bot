import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 3100);
const TG_PORT = Number(process.env.E2E_TG_PORT || 3999);
const channel = process.env.PLAYWRIGHT_CHANNEL || '';

// Явно перекрываем .env.local и внешние переменные: E2E работает только с памятью процесса
// и фейковым Telegram API, не трогая реальный Upstash и прод-бота.
const serverEnv = {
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
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  KV_REST_API_URL: '',
  KV_REST_API_TOKEN: '',
  TELEGRAM_API_ROOT: `http://127.0.0.1:${TG_PORT}`,
  E2E_TG_PORT: String(TG_PORT),
};

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(channel ? { channel } : {}),
      },
    },
  ],
  webServer: [
    {
      command: 'node e2e/fake-telegram-server.mjs',
      url: `http://127.0.0.1:${TG_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30000,
      env: { E2E_TG_PORT: String(TG_PORT) },
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}/api/webhook`,
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: serverEnv,
    },
  ],
});
