#!/usr/bin/env node
/**
 * Проверка контрактов после сборки:
 *  1) все коды из lib/error-codes.js переведены на en/ru/es и не имеют опечаток в исходниках;
 *  2) документация api-errors содержит все коды и plain-text контракт /api/webhook;
 *  3) в клиентском бандле (.next/static) нет серверных ключей bot.* / api.*,
 *     кроме явно разрешённых клиентских ключей (тех, что есть в lib/i18n/client.js).
 *
 * Запуск: npm run build && npm run check:contracts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkApiErrorDocs,
  checkCatalogTranslations,
  scanErrorCodeSources,
} from './lib/error-code-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const info = [];

const { API_ERROR_CODES, isApiErrorCode } = await import('../lib/error-codes.ts');
const i18n = await import('../lib/i18n/index.ts');
const clientI18n = await import('../lib/i18n/client.ts');

// 1. Каталог кодов ошибок: переводы + отсутствие опечаток в исходниках.
const translations = checkCatalogTranslations({
  codes: API_ERROR_CODES,
  hasMessage: i18n.hasMessage,
  t: i18n.t,
});
for (const code of translations.missingKeys) problems.push(`error code ${code}: missing in dictionaries`);
for (const item of translations.missingLocales) problems.push(`error code ${item.slice(0, item.lastIndexOf(':'))}: empty ${item.slice(item.lastIndexOf(':') + 1)} translation`);
info.push(`error codes checked: ${API_ERROR_CODES.length}`);

const scan = scanErrorCodeSources({ rootDir: ROOT });
for (const item of scan.unknownLiterals) {
  problems.push(`unknown api code literal ${item.code} at ${item.where}`);
}
for (const call of scan.directCalls) {
  if (!isApiErrorCode(call.code)) problems.push(`unknown api code in ${call.name} call at ${call.where}: ${call.code}`);
}
info.push(`source files scanned: ${scan.filesScanned}`);

// 2. Документация: коды каталога и plain-text контракт /api/webhook.
const docs = checkApiErrorDocs({ rootDir: ROOT, codes: API_ERROR_CODES });
for (const problem of docs.problems) problems.push(`docs: ${problem}`);
info.push(`api-errors docs checked: ${docs.docsChecked}`);

// 3. Клиентский бандл: никаких серверных ключей bot.* / api.*.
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
