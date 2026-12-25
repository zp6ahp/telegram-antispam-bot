/**
 * Общее сканирование кодов ошибок API для тестов и CI-проверки контрактов.
 * Используется в tests/error-codes.test.mjs и scripts/check-contracts.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isApiErrorCode } from '../../lib/error-codes.js';

export const SCAN_DIRS = ['lib', 'app', 'scripts', 'components'];

// Служебные скрипты, которые сами содержат строки кодов/шаблоны и не являются прикладным кодом.
export const SKIP_FILES = new Set([
  path.join('scripts', 'check-contracts.mjs'),
  path.join('scripts', 'build-api-errors.mjs'),
  path.join('scripts', 'lib', 'error-code-scan.mjs'),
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

// Строки API, не являющиеся кодами ошибок: роли, предупреждения, подписи, алерты.
export const NON_ERROR_API_KEYS = new Set([
  'api.ads.duplicateSkippedAlert',
  'api.ads.sendError',
  'api.setup.warningRedis',
  'api.setup.warningToken',
  'api.roleAdmin',
  'api.roleSetup',
]);

export const DOC_FILES = ['docs/api-errors.md', 'docs/api-errors.ru.md', 'docs/api-errors.es.md'];

// Маркеры plain-text контракта /api/webhook, которые обязаны быть в каждой локали документации.
export const WEBHOOK_PLAIN_TEXT_MARKERS = [
  '/api/webhook',
  'webhook secret is not configured',
  'service unavailable',
  'forbidden',
];

const CALL_PATTERNS = [
  { name: 'apiError', re: /apiError(?:Payload)?\(\s*[^,\n]+,\s*'([^']+)'/g },
  { name: 'apiError variable fallback', re: /apiError\(\s*[^,\n]+,\s*[^,\n]+?\|\|\s*'([^']+)'/g },
  { name: 'AppError', re: /AppError\(\s*'([^']+)'/g },
  { name: 'errorCode', re: /errorCode\(\s*'([^']+)'/g },
];

export function walkSourceFiles(rootDir, dir, out = []) {
  const full = path.join(rootDir, dir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(rootDir, rel, out);
    else if (/\.(?:js|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

/**
 * Сканирует исходники: литералы api.*, вызовы apiError/AppError/errorCode.
 * @returns {{filesScanned:number, unknownLiterals:Array<{code:string,where:string}>, directCalls:Array<{name:string,code:string,where:string}>, apiErrorLiteralCalls:number, usedCodes:Set<string>}}
 */
export function scanErrorCodeSources({ rootDir = process.cwd(), dirs = SCAN_DIRS } = {}) {
  const files = dirs.flatMap((dir) => walkSourceFiles(rootDir, dir));
  const unknownLiterals = [];
  const usedCodes = new Set();
  const directCalls = [];
  let apiErrorLiteralCalls = 0;
  let filesScanned = 0;

  for (const rel of files) {
    if (SKIP_FILES.has(rel)) continue;
    filesScanned++;
    const text = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    for (const match of text.matchAll(/'((?:api)\.[A-Za-z0-9_.]+)'/g)) {
      const code = match[1];
      const line = text.slice(0, match.index).split('\n').length;
      if (isApiErrorCode(code)) {
        usedCodes.add(code);
      } else if (!NON_ERROR_API_KEYS.has(code)) {
        unknownLiterals.push({ code, where: `${rel}:${line}` });
      }
    }
    for (const { name, re } of CALL_PATTERNS) {
      for (const match of text.matchAll(re)) {
        const code = match[1];
        const line = text.slice(0, match.index).split('\n').length;
        directCalls.push({ name, code, where: `${rel}:${line}` });
        if (name.startsWith('apiError')) apiErrorLiteralCalls++;
      }
    }
  }

  return { filesScanned, unknownLiterals, directCalls, apiErrorLiteralCalls, usedCodes };
}

/** Проверяет, что в каждой локали документации есть все коды каталога и plain-text маркеры /api/webhook. */
export function checkApiErrorDocs({ rootDir = process.cwd(), codes, docs = DOC_FILES, webhookMarkers = WEBHOOK_PLAIN_TEXT_MARKERS } = {}) {
  const problems = [];
  let docsChecked = 0;
  for (const file of docs) {
    const full = path.join(rootDir, file);
    if (!fs.existsSync(full)) {
      problems.push(`${file}: missing`);
      continue;
    }
    docsChecked++;
    const text = fs.readFileSync(full, 'utf8');
    if (!text.startsWith('<!-- AUTO-GENERATED')) {
      problems.push(`${file}: missing AUTO-GENERATED header`);
    }
    for (const code of codes || []) {
      if (!text.includes(code)) problems.push(`${file}: missing code ${code}`);
    }
    for (const marker of webhookMarkers) {
      if (!text.includes(marker)) problems.push(`${file}: missing plain-text /api/webhook marker "${marker}"`);
    }
  }
  return { problems, docsChecked };
}

/** Проверяет наличие каждого кода каталога и его переводов в en/ru/es. */
export function checkCatalogTranslations({ codes, hasMessage, t, locales = ['en', 'ru', 'es'] } = {}) {
  const missingKeys = [];
  const missingLocales = [];
  for (const code of codes || []) {
    if (!hasMessage(code)) {
      missingKeys.push(code);
      continue;
    }
    for (const locale of locales) {
      const text = t(locale, code);
      if (!text || text === code || typeof text !== 'string') missingLocales.push(`${code}:${locale}`);
    }
  }
  return { missingKeys, missingLocales };
}
