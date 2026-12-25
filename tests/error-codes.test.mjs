import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  API_ERROR_CODES, API_ERROR_CODE_SET, isApiErrorCode,
} from '../lib/error-codes.js';
import { hasMessage, t } from '../lib/i18n/index.js';
import {
  NON_ERROR_API_KEYS,
  checkApiErrorDocs,
  checkCatalogTranslations,
  scanErrorCodeSources,
} from '../scripts/lib/error-code-scan.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('error code catalog: unique, translatable and complete', () => {
  const unique = new Set(API_ERROR_CODES);
  check('catalog: non-empty and unique', API_ERROR_CODES.length > 50 && unique.size === API_ERROR_CODES.length, `count=${API_ERROR_CODES.length}`);
  check('catalog: set matches array and helper works', API_ERROR_CODE_SET.size === API_ERROR_CODES.length && isApiErrorCode(API_ERROR_CODES[0]) && !isApiErrorCode('api.notARealCode'));

  const nonApi = API_ERROR_CODES.filter((code) => !code.startsWith('api.'));
  const { missingKeys, missingLocales } = checkCatalogTranslations({
    codes: API_ERROR_CODES, hasMessage, t,
  });
  check('catalog: every code starts with api.', nonApi.length === 0, nonApi.join(', '));
  check('catalog: every code exists in dictionaries', missingKeys.length === 0, missingKeys.join(', '));
  check('catalog: every code has en/ru/es translations', missingLocales.length === 0, missingLocales.join(', '));

  const missingNonError = [...NON_ERROR_API_KEYS].filter((key) => !hasMessage(key));
  check('catalog: non-error API whitelist keys exist in dictionaries', missingNonError.length === 0, missingNonError.join(', '));

  // Документация: все коды каталога + plain-text контракт /api/webhook в en/ru/es.
  const docs = checkApiErrorDocs({ rootDir: ROOT_DIR, codes: API_ERROR_CODES });
  check('docs: api-errors lists every catalog code and plain-text /api/webhook contract in en/ru/es', docs.problems.length === 0 && docs.docsChecked === 3, docs.problems.slice(0, 5).join('; '));

  // Валидация рекламы: единый код + плейсхолдер details во всех локалях.
  const detailsOk = ['en', 'ru', 'es'].every((locale) =>
    t(locale, 'api.ads.validationFailed', { details: 'X' }).includes('X')
  );
  check('catalog: validationFailed interpolates {details} in all locales', detailsOk);
});

test('error code catalog: no typos in apiError/AppError/errorCode and source literals', () => {
  const scan = scanErrorCodeSources({ rootDir: ROOT_DIR });
  const unknownList = scan.unknownLiterals.map((item) => `${item.code} (${item.where})`);
  check('source scan: every api.* literal is catalogued or explicitly whitelisted', unknownList.length === 0, unknownList.join('; '));

  const badCalls = scan.directCalls.filter((call) => !isApiErrorCode(call.code));
  check('source scan: apiError/AppError/errorCode literal codes exist in catalog', badCalls.length === 0, JSON.stringify(badCalls));
  check('source scan: apiError literal calls are detected', scan.apiErrorLiteralCalls >= 20, String(scan.apiErrorLiteralCalls));

  const unused = API_ERROR_CODES.filter((code) => !scan.usedCodes.has(code));
  check('source scan: every catalog code is used in source', unused.length === 0, unused.join(', '));
});

test('error code helpers: docs/catalog/scan edge branches', () => {
  // checkApiErrorDocs: missing file, missing header, missing code, missing marker.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asb-docs-'));
  try {
    fs.writeFileSync(path.join(tmp, 'a.md'), '# no header\n');
    fs.writeFileSync(path.join(tmp, 'b.md'), '<!-- AUTO-GENERATED -->\napi.known\n');
    const docs = checkApiErrorDocs({
      rootDir: tmp,
      codes: ['api.known', 'api.missing'],
      docs: ['a.md', 'b.md', 'c.md'],
      webhookMarkers: ['/api/webhook'],
    });
    check(
      'checkApiErrorDocs: reports missing file/header/code/marker',
      docs.docsChecked === 2 &&
        docs.problems.some((x) => x.includes('c.md: missing')) &&
        docs.problems.some((x) => x.includes('a.md: missing AUTO-GENERATED')) &&
        docs.problems.some((x) => x.includes('b.md: missing code api.missing')) &&
        docs.problems.some((x) => x.includes('missing plain-text /api/webhook marker')),
      JSON.stringify(docs)
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // checkCatalogTranslations: missing key + missing locale.
  const translations = checkCatalogTranslations({
    codes: ['api.known', 'api.missing', 'api.empty'],
    hasMessage: (code) => code !== 'api.missing',
    t: (locale, code) => (code === 'api.empty' && locale === 'es' ? '' : `${locale}:${code}`),
  });
  check(
    'checkCatalogTranslations: reports missing key and empty locale',
    translations.missingKeys.includes('api.missing') && translations.missingLocales.includes('api.empty:es'),
    JSON.stringify(translations)
  );

  // scanErrorCodeSources: unknown literal, whitelisted literal, bad direct calls, used code.
  const scanRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'asb-scan-'));
  try {
    fs.mkdirSync(path.join(scanRoot, 'lib'));
    fs.writeFileSync(path.join(scanRoot, 'lib', 'sample.js'), [
      "const a = 'api.notInCatalog';",
      "const b = 'api.roleAdmin';",
      "const c = 'api.unauthorized';",
      "apiError(locale, 'api.badCall');",
      "AppError('api.badApp');",
      "errorCode('api.unauthorized');",
      "apiError(locale, result.code || 'api.badFallback');",
    ].join('\n'));
    fs.writeFileSync(path.join(scanRoot, 'lib', 'ignored.js'), "/* ignored */");
    const scan = scanErrorCodeSources({ rootDir: scanRoot, dirs: ['lib', 'missing-dir'] });
    check(
      'scanErrorCodeSources: detects unknown/whitelisted/used/call codes',
      scan.filesScanned === 2 && scan.unknownLiterals.some((x) => x.code === 'api.notInCatalog') &&
        scan.usedCodes.has('api.unauthorized') && !scan.unknownLiterals.some((x) => x.code === 'api.roleAdmin') &&
        scan.directCalls.some((x) => x.name === 'apiError' && x.code === 'api.badCall') &&
        scan.directCalls.some((x) => x.name === 'AppError' && x.code === 'api.badApp') &&
        scan.directCalls.some((x) => x.name === 'errorCode' && x.code === 'api.unauthorized') &&
        scan.directCalls.some((x) => x.name.includes('fallback') && x.code === 'api.badFallback'),
      JSON.stringify(scan)
    );
  } finally {
    fs.rmSync(scanRoot, { recursive: true, force: true });
  }
});

test('error code catalog: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL ERROR CODE CATALOG TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
