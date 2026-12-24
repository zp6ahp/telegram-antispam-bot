import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  API_ERROR_CODES, API_ERROR_CODE_SET, isApiErrorCode,
} from '../lib/error-codes.js';
import { hasMessage, t } from '../lib/i18n/index.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['lib', 'app', 'scripts', 'components'];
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
// Строки API, не являющиеся кодами ошибок: роли, предупреждения, подписи, алерты.
const NON_ERROR_API_KEYS = new Set([
  'api.ads.duplicateSkippedAlert',
  'api.ads.sendError',
  'api.setup.warningRedis',
  'api.setup.warningToken',
  'api.roleAdmin',
  'api.roleSetup',
]);

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT_DIR, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else if (/\.(?:js|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

test('error code catalog: unique, translatable and complete', () => {
  const unique = new Set(API_ERROR_CODES);
  check('catalog: non-empty and unique', API_ERROR_CODES.length > 50 && unique.size === API_ERROR_CODES.length, `count=${API_ERROR_CODES.length}`);
  check('catalog: set matches array and helper works', API_ERROR_CODE_SET.size === API_ERROR_CODES.length && isApiErrorCode(API_ERROR_CODES[0]) && !isApiErrorCode('api.notARealCode'));

  const missingKey = [];
  const missingLocale = [];
  for (const code of API_ERROR_CODES) {
    if (!code.startsWith('api.')) missingKey.push(code);
    if (!hasMessage(code)) {
      missingKey.push(code);
      continue;
    }
    for (const locale of ['en', 'ru', 'es']) {
      const text = t(locale, code);
      if (!text || text === code || typeof text !== 'string') missingLocale.push(`${code}:${locale}`);
    }
  }
  check('catalog: every code exists in dictionaries', missingKey.length === 0, missingKey.join(', '));
  check('catalog: every code has en/ru/es translations', missingLocale.length === 0, missingLocale.join(', '));

  const missingNonError = [...NON_ERROR_API_KEYS].filter((key) => !hasMessage(key));
  check('catalog: non-error API whitelist keys exist in dictionaries', missingNonError.length === 0, missingNonError.join(', '));

  // Документация должна перечислять каждый код каталога (en/ru/es).
  const missingDocs = [];
  for (const file of ['docs/api-errors.md', 'docs/api-errors.ru.md', 'docs/api-errors.es.md']) {
    const full = path.join(ROOT_DIR, file);
    if (!fs.existsSync(full)) {
      missingDocs.push(`${file}:missing`);
      continue;
    }
    const text = fs.readFileSync(full, 'utf8');
    for (const code of API_ERROR_CODES) {
      if (!text.includes(code)) missingDocs.push(`${file}:${code}`);
    }
  }
  check('docs: api-errors lists every catalog code in en/ru/es', missingDocs.length === 0, missingDocs.slice(0, 5).join(', '));

  // Валидация рекламы: единый код + плейсхолдер details во всех локалях.
  const detailsOk = ['en', 'ru', 'es'].every((locale) =>
    t(locale, 'api.ads.validationFailed', { details: 'X' }).includes('X')
  );
  check('catalog: validationFailed interpolates {details} in all locales', detailsOk);
});

test('error code catalog: no typos in apiError/AppError/errorCode and source literals', () => {
  const files = SCAN_DIRS.flatMap((dir) => walk(dir));
  const unknownLiterals = new Map();
  const usedCodes = new Set();
  const directCalls = [];
  let apiErrorLiteralCalls = 0;
  const callPatterns = [
    { name: 'apiError', re: /apiError(?:Payload)?\(\s*[^,\n]+,\s*'([^']+)'/g },
    { name: 'apiError variable fallback', re: /apiError\(\s*[^,\n]+,\s*[^,\n]+?\|\|\s*'([^']+)'/g },
    { name: 'AppError', re: /AppError\(\s*'([^']+)'/g },
    { name: 'errorCode', re: /errorCode\(\s*'([^']+)'/g },
  ];

  for (const rel of files) {
    if (SKIP_FILES.has(rel)) continue;
    const text = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    for (const match of text.matchAll(/'((?:api)\.[A-Za-z0-9_.]+)'/g)) {
      const code = match[1];
      const line = text.slice(0, match.index).split('\n').length;
      if (isApiErrorCode(code)) {
        usedCodes.add(code);
      } else if (!NON_ERROR_API_KEYS.has(code)) {
        if (!unknownLiterals.has(code)) unknownLiterals.set(code, []);
        unknownLiterals.get(code).push(`${rel}:${line}`);
      }
    }
    for (const { name, re } of callPatterns) {
      for (const match of text.matchAll(re)) {
        const code = match[1];
        const line = text.slice(0, match.index).split('\n').length;
        directCalls.push({ name, code, where: `${rel}:${line}` });
        if (name.startsWith('apiError')) apiErrorLiteralCalls++;
      }
    }
  }

  const unknownList = [...unknownLiterals.entries()].map(([code, where]) => `${code} (${where.join(', ')})`);
  check('source scan: every api.* literal is catalogued or explicitly whitelisted', unknownList.length === 0, unknownList.join('; '));

  const badCalls = directCalls.filter((call) => !isApiErrorCode(call.code));
  check('source scan: apiError/AppError/errorCode literal codes exist in catalog', badCalls.length === 0, JSON.stringify(badCalls));
  check('source scan: apiError literal calls are detected', apiErrorLiteralCalls >= 20, String(apiErrorLiteralCalls));

  const unused = API_ERROR_CODES.filter((code) => !usedCodes.has(code));
  check('source scan: every catalog code is used in source', unused.length === 0, unused.join(', '));
});

test('error code catalog: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL ERROR CODE CATALOG TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
