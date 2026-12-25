#!/usr/bin/env node
/**
 * Генерирует docs/api-errors{.md,.ru.md,.es.md} из lib/error-codes.js, словарей i18n
 * и шаблонов scripts/api-errors-templates/{en,ru,es}.md.
 * Использование:
 *   node scripts/build-api-errors.mjs          — перезаписать документацию
 *   node scripts/build-api-errors.mjs --check  — проверить, что файлы актуальны (exit 1 при расхождении)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { API_ERROR_CODES } from '../lib/error-codes.js';
import { t } from '../lib/i18n/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE_DIR = path.join(ROOT, 'scripts', 'api-errors-templates');
const CHECK = process.argv.includes('--check');

const DOCS = {
  en: 'docs/api-errors.md',
  ru: 'docs/api-errors.ru.md',
  es: 'docs/api-errors.es.md',
};

const escapeCell = (text) => String(text).replace(/\|/g, '\\|');
const jsonBlock = (value) => JSON.stringify(value, null, 2);

export function buildApiErrorDoc(locale) {
  const templatePath = path.join(TEMPLATE_DIR, `${locale}.md`);
  const template = fs.readFileSync(templatePath, 'utf8');

  const shapeExample = jsonBlock({
    ok: false,
    code: 'api.admin.invalidId',
    error: t(locale, 'api.admin.invalidId', { item: 'abc' }),
  });
  const details = `${t(locale, 'api.ads.textRequired')} ${t(locale, 'api.ads.photoInvalid')}`;
  const validationExample = jsonBlock({
    ok: false,
    code: 'api.ads.validationFailed',
    errors: ['api.ads.textRequired', 'api.ads.photoInvalid'],
    error: t(locale, 'api.ads.validationFailed', { details }),
  });
  const catalogTable = API_ERROR_CODES
    .map((code) => `| \`${code}\` | ${escapeCell(t(locale, code))} |`)
    .join('\n');

  return template
    .replace('{{SHAPE_EXAMPLE}}', shapeExample)
    .replace('{{VALIDATION_EXAMPLE}}', validationExample)
    .replace('{{CATALOG_TABLE}}', catalogTable);
}

export function expectedDocs() {
  return Object.fromEntries(Object.entries(DOCS).map(([locale, rel]) => [rel, buildApiErrorDoc(locale)]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const docs = expectedDocs();
  if (CHECK) {
    const stale = [];
    for (const [rel, content] of Object.entries(docs)) {
      const full = path.join(ROOT, rel);
      if (!fs.existsSync(full)) stale.push(`${rel} (missing)`);
      else if (fs.readFileSync(full, 'utf8') !== content) stale.push(`${rel} (outdated)`);
    }
    if (stale.length) {
      console.error('❌ API error docs are out of date. Run `npm run docs:errors`:');
      for (const item of stale) console.error(`  - ${item}`);
      process.exit(1);
    }
    console.log(`✅ API error docs up to date (${Object.keys(docs).length} files, ${API_ERROR_CODES.length} codes)`);
  } else {
    for (const [rel, content] of Object.entries(docs)) {
      fs.writeFileSync(path.join(ROOT, rel), content);
      console.log(`wrote ${rel} (${API_ERROR_CODES.length} codes)`);
    }
  }
}
