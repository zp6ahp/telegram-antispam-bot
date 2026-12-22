#!/usr/bin/env node
/**
 * Устанавливает вебхук Telegram и меню команд для бота.
 *
 * Использование:
 *   npm run setup            — установить вебхук
 *   npm run setup -- --drop  — установить вебхук и сбросить очередь старых обновлений
 *   npm run setup -- --delete — удалить вебхук
 *
 * Настройки берутся из панели (Redis), а при отсутствии — из переменных окружения
 * (.env.local, .env или окружение процесса). Секрет вебхука обязателен: без него
 * /api/webhook отклоняет все запросы (fail-closed).
 */

import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../lib/runtime-config.js';
import { applyWebhook, removeWebhook, BOT_COMMANDS } from '../lib/webhook-setup.js';

function loadEnvFile(file) {
  const full = path.resolve(process.cwd(), file);
  if (!fs.existsSync(full)) return;
  const content = fs.readFileSync(full, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const args = new Set(process.argv.slice(2));

async function main() {
  const config = await getConfig();

  if (!config.botToken) {
    console.error('❌ Токен бота не задан. Укажите его в панели или добавьте BOT_TOKEN в .env.local / переменные окружения.');
    process.exitCode = 1;
    return;
  }

  if (args.has('--delete')) {
    await removeWebhook({ dropPendingUpdates: args.has('--drop') });
    console.log('✅ Вебхук удалён.');
    return;
  }

  if (!config.appUrl) {
    console.error('❌ APP_URL не задан. Укажите публичный HTTPS-адрес приложения, например https://my-bot.vercel.app');
    process.exitCode = 1;
    return;
  }
  if (!/^https:\/\//i.test(config.appUrl)) {
    console.error('❌ APP_URL должен начинаться с https:// — Telegram принимает вебхуки только по HTTPS.');
    process.exitCode = 1;
    return;
  }
  if (!config.webhookSecret) {
    console.error('❌ Секрет вебхука не задан. Задайте TELEGRAM_WEBHOOK_SECRET в .env.local / переменных окружения или сохраните секрет в панели.');
    process.exitCode = 1;
    return;
  }

  const result = await applyWebhook({ dropPendingUpdates: args.has('--drop') });
  const info = result.webhook || {};
  console.log('✅ Вебхук установлен:', result.webhookUrl);
  console.log('   Ожидает обновлений:', info.pending_update_count ?? 0);
  if (info.last_error_message) {
    console.log('   ⚠️ Последняя ошибка доставки:', info.last_error_message);
  }
  console.log('   Команды бота:', BOT_COMMANDS.map((c) => `/${c.command}`).join(', '));
}

main().catch((error) => {
  console.error('❌ Ошибка:', error?.description || error?.message || error);
  process.exit(1);
});
