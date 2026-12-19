#!/usr/bin/env node
/**
 * Устанавливает вебхук Telegram и меню команд для бота.
 *
 * Использование:
 *   npm run setup            — установить вебхук
 *   npm run setup -- --drop  — установить вебхук и сбросить очередь старых обновлений
 *   npm run setup -- --delete — удалить вебхук
 *
 * Переменные окружения берутся из .env.local, .env или из окружения процесса.
 */

import fs from 'node:fs';
import path from 'node:path';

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

const token = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const appUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const args = new Set(process.argv.slice(2));

if (!token) {
  console.error('❌ BOT_TOKEN не задан. Добавьте его в .env.local или в переменные окружения.');
  process.exit(1);
}

async function callApi(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    throw new Error(`${method}: ${data.description || `HTTP ${res.status}`}`);
  }
  return data.result;
}

const ALLOWED_UPDATES = ['message', 'callback_query', 'my_chat_member', 'chat_member', 'chat_join_request'];

const COMMANDS = [
  { command: 'help', description: 'Справка по командам' },
  { command: 'rules', description: 'Правила чата' },
  { command: 'report', description: 'Пожаловаться на сообщение' },
  { command: 'warns', description: 'Предупреждения пользователя' },
  { command: 'id', description: 'ID чата и пользователя' },
  { command: 'settings', description: 'Настройки чата (для админов)' },
  { command: 'admin', description: 'Веб-панель управления' },
];

async function main() {
  if (args.has('--delete')) {
    await callApi('deleteWebhook', { drop_pending_updates: args.has('--drop') });
    console.log('✅ Вебхук удалён.');
    return;
  }

  if (!appUrl) {
    console.error('❌ APP_URL не задан. Укажите публичный HTTPS-адрес приложения, например https://my-bot.vercel.app');
    process.exit(1);
  }
  if (!/^https:\/\//i.test(appUrl)) {
    console.error('❌ APP_URL должен начинаться с https:// — Telegram принимает вебхуки только по HTTPS.');
    process.exit(1);
  }

  const webhookUrl = `${appUrl}/api/webhook`;
  const payload = {
    url: webhookUrl,
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: args.has('--drop'),
  };
  if (webhookSecret) payload.secret_token = webhookSecret;

  await callApi('setWebhook', payload);
  await callApi('setMyCommands', { commands: COMMANDS });
  const info = await callApi('getWebhookInfo');

  console.log('✅ Вебхук установлен:', info.url);
  console.log('   Ожидает обновлений:', info.pending_update_count ?? 0);
  if (info.last_error_message) {
    console.log('   ⚠️ Последняя ошибка доставки:', info.last_error_message);
  }
  console.log('   Команды бота:', COMMANDS.map((c) => `/${c.command}`).join(', '));
}

main().catch((error) => {
  console.error('❌ Ошибка:', error?.message || error);
  process.exit(1);
});
