#!/usr/bin/env node
/**
 * Проверка контрактов после сборки:
 *  1) все коды из lib/error-codes.js переведены на en/ru/es и не имеют опечаток в исходниках;
 *  2) в клиентском бандле (.next/static) нет серверных ключей bot.* / api.*,
 *     кроме явно разрешённых клиентских ключей (тех, что есть в lib/i18n/client.js).
 *
 * Запуск: npm run build && npm run check:contracts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const info = [];

const { API_ERROR_CODES, isApiErrorCode } = await import('../lib/error-codes.js');
const i18n = await import('../lib/i18n/index.js');
const clientI18n = await import('../lib/i18n/client.js');

// 1. Каталог кодов ошибок: переводы + отсутствие опечаток в исходниках.
const NON_ERROR_API_KEYS = new Set([
  'api.ads.duplicateSkippedAlert',
  'api.ads.sendError',
  'api.setup.warningRedis',
  'api.setup.warningToken',
  'api.roleAdmin',
  'api.roleSetup',
]);
for (const code of API_ERROR_CODES) {
  if (!i18n.hasMessage(code)) {
    problems.push(`error code ${code}: missing in dictionaries`);
    continue;
  }
  for (const locale of ['en', 'ru', 'es']) {
    const text = i18n.t(locale, code);
    if (!text || text === code) problems.push(`error code ${code}: empty ${locale} translation`);
  }
}
info.push(`error codes checked: ${API_ERROR_CODES.length}`);

const SKIP_FILES = new Set([
  path.join('scripts', 'check-contracts.mjs'),
  path.join('lib', 'error-codes.js'),
  path.join('lib', 'i18n', 'messages', 'api.js'),
  path.join('lib', 'i18n', 'messages', 'panel', 'system.js'),
  path.join('lib', 'i18n', 'messages', 'panel', 'settings', 'stop.js'),
  path.join('lib', 'i18n', 'messages', 'panel', 'settings', 'newbies.js'),
  path.join('lib', 'i18n', 'messages', 'panel', 'settings', 'rules.js'),
  path.join('lib', 'i18n', 'messages', 'bot.js'),
  path.join('lib', 'i18n', 'messages', 'common.js'),
  path.join('lib', 'i18n', 'messages', 'panel.js'),
]);
const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else if (/\.(?:js|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
};
const sourceDirs = ['lib', 'app', 'scripts', 'components'].filter((d) => fs.existsSync(path.join(ROOT, d)));
for (const rel of sourceDirs.flatMap((dir) => walk(dir))) {
  if (SKIP_FILES.has(rel)) continue;
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const match of text.matchAll(/'((?:api)\.[A-Za-z0-9_.]+)'/g)) {
    const code = match[1];
    if (!isApiErrorCode(code) && !NON_ERROR_API_KEYS.has(code)) {
      const line = text.slice(0, match.index).split('\n').length;
      problems.push(`unknown api code literal ${code} at ${rel}:${line}`);
    }
  }
}

// 2. Клиентский бандл: никаких серверных ключей bot.* / api.*.
const staticDir = path.join(ROOT, '.next', 'static');
if (!fs.existsSync(staticDir)) {
  problems.push('.next/static not found — run npm run build first');
} else {
  const clientAllowed = new Set(clientI18n.messageKeys());
  const forbidden = i18n
    .messageKeys()
    .filter((key) => (key.startsWith('bot.') || key.startsWith('api.')) && !clientAllowed.has(key));
  const staticFiles = [];
  const walkStatic = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkStatic(full);
      else if (/\.(?:js|mjs|css|html|json|txt)$/.test(entry.name)) staticFiles.push(full);
    }
  };
  walkStatic(staticDir);
  const contents = staticFiles.map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
  let allowedFound = 0;
  for (const key of forbidden) {
    const hit = contents.find(({ text }) => text.includes(key));
    if (hit) problems.push(`server i18n key leaked into client bundle: ${key} (${path.relative(ROOT, hit.file)})`);
  }
  for (const key of clientAllowed) {
    if (!key.startsWith('api.') && !key.startsWith('bot.')) continue;
    if (contents.some(({ text }) => text.includes(key))) allowedFound++;
  }
  if (allowedFound === 0 && clientAllowed.has('api.ads.duplicateSkippedAlert')) {
    problems.push('client bundle check is suspicious: allowed client key api.ads.duplicateSkippedAlert not found in .next/static');
  }
  info.push(`static files scanned: ${staticFiles.length}`);
  info.push(`server-only bot/api keys forbidden: ${forbidden.length}`);
  info.push(`allowed client bot/api keys present: ${allowedFound}`);
}

if (problems.length) {
  console.error('❌ Contract checks failed:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('✅ Contract checks passed:');
for (const line of info) console.log(`   ${line}`);
