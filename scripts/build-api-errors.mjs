#!/usr/bin/env node
/**
 * Генерирует docs/api-errors{.md,.ru.md,.es.md} из lib/error-codes.js и словарей i18n.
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
const CHECK = process.argv.includes('--check');

const L = {
  en: {
    title: 'API error contract',
    intro: 'All localized API errors return JSON with a stable error code and a translated message. Translation happens only at the API boundary; services, validation and repositories return codes (or `AppError`), not final strings.',
    shapeTitle: 'Response shape',
    shape: '`code` is the stable key from `lib/error-codes.js`; `error` is the localized message (`t(locale, code, params)`). Additional fields are allowed when needed (for example `setupRequired`, `ad`, `webhookResult`).',
    rulesTitle: 'Localization rules',
    rules: [
      'Services and validation return `{ ok: false, code, params }` or throw `AppError(code, params)`.',
      'Routes and API handlers translate codes via `apiError(locale, code, params, status, extra)` or `apiErrorPayload(locale, code, params)`.',
      'Webhook status/result codes are localized with `localizeWebhookStatus` / `localizeWebhookResult` before being sent to the client.',
      '`locale` is resolved from the `asb_locale` cookie, `x-asb-locale` header, `Accept-Language`, or the default locale (`en`).',
      'Dynamic provider texts (Telegram API errors, stored `ad.lastError`, cron heartbeat alert text) stay dynamic/sanitized strings and are documented below.',
    ],
    validationTitle: 'Validation errors (ads)',
    validation: 'Ad validation uses one stable code and an `errors` array of individual codes, while `error` contains the localized joined details (`{details}`):',
    specialTitle: 'Special and non-localizable responses',
    special: [
      '`ACCESS_UNKNOWN` — `resolveChat` overrides `code` with `ACCESS_UNKNOWN` for a 503 access-check failure; `error` is localized via `api.accessUnknown`.',
      '`POST /api/webhook` is a Telegram webhook endpoint and returns plain text (`forbidden`, `webhook secret is not configured`, `service unavailable`) by design; it is not localized. `GET /api/webhook` is a JSON health check.',
      '`POST /api/admin/system/webhook` normalizes a Telegram API failure into `api.webhook.apiError` (`params.desc` sanitized, no token/URL) and returns it both in the top-level `error` and in `webhookResult`.',
      '`/api/setup` non-coded errors are sanitized Telegram API messages (`sanitizeTelegramError`); coded errors use `apiError`.',
      '`api.ads.sendError` is a fallback label stored in `ad.lastError`/send results, not an API error code.',
      '`api.ads.duplicateSkippedAlert` is an alert label used in the cron heartbeat and panel, not an error code.',
      '`api.cron.runFailed` and `api.cron.readFailed` localize cron failures; the heartbeat stores the raw diagnostic `error` string separately.',
    ],
    catalogTitle: 'Error code catalog',
    codeCol: 'Code',
    msgCol: 'English message',
    sourceLine: 'Source of truth: `lib/error-codes.js`. Coverage guards: `tests/error-codes.test.mjs` and `npm run check:contracts`.',
  },
  ru: {
    title: 'Контракт ошибок API',
    intro: 'Все локализуемые ошибки API возвращают JSON со стабильным кодом и переведённым сообщением. Перевод выполняется только на границе API; сервисы, валидация и репозитории возвращают коды (или `AppError`), а не готовые строки.',
    shapeTitle: 'Формат ответа',
    shape: '`code` — стабильный ключ из `lib/error-codes.js`; `error` — локализованное сообщение (`t(locale, code, params)`). Дополнительные поля допустимы при необходимости (например, `setupRequired`, `ad`, `webhookResult`).',
    rulesTitle: 'Правила локализации',
    rules: [
      'Сервисы и валидация возвращают `{ ok: false, code, params }` или бросают `AppError(code, params)`.',
      'Маршруты и обработчики API переводят коды через `apiError(locale, code, params, status, extra)` или `apiErrorPayload(locale, code, params)`.',
      'Коды статуса/результата вебхука локализуются через `localizeWebhookStatus` / `localizeWebhookResult` перед отправкой клиенту.',
      '`locale` определяется из cookie `asb_locale`, заголовка `x-asb-locale`, `Accept-Language` или локали по умолчанию (`en`).',
      'Динамические тексты провайдера (ошибки Telegram API, сохранённый `ad.lastError`, текст алерта cron) остаются динамическими/санитизированными строками и описаны ниже.',
    ],
    validationTitle: 'Ошибки валидации (реклама)',
    validation: 'Валидация рекламы использует один стабильный код и массив `errors` из отдельных кодов, а `error` содержит локализованные детали (`{details}`):',
    specialTitle: 'Особые и нелокализуемые ответы',
    special: [
      '`ACCESS_UNKNOWN` — `resolveChat` подменяет `code` на `ACCESS_UNKNOWN` при ошибке проверки доступа (503); `error` локализуется через `api.accessUnknown`.',
      '`POST /api/webhook` — эндпоинт вебхука Telegram, по дизайну возвращает plain text (`forbidden`, `webhook secret is not configured`, `service unavailable`) и не локализуется. `GET /api/webhook` — JSON health-check.',
      '`POST /api/admin/system/webhook` нормализует ошибку Telegram API в `api.webhook.apiError` (`params.desc` санитизирован, без токена/URL) и возвращает её и в верхнеуровневом `error`, и в `webhookResult`.',
      'Некодированные ошибки `/api/setup` — санитизированные сообщения Telegram API (`sanitizeTelegramError`); кодированные ошибки используют `apiError`.',
      '`api.ads.sendError` — запасная подпись, сохраняемая в `ad.lastError`/результатах отправки, а не код ошибки API.',
      '`api.ads.duplicateSkippedAlert` — текст алерта для heartbeat cron и панели, а не код ошибки.',
      '`api.cron.runFailed` и `api.cron.readFailed` локализуют ошибки cron; heartbeat отдельно сохраняет сырую диагностическую строку `error`.',
    ],
    catalogTitle: 'Каталог кодов ошибок',
    codeCol: 'Код',
    msgCol: 'Сообщение (ru)',
    sourceLine: 'Источник истины: `lib/error-codes.js`. Проверки: `tests/error-codes.test.mjs` и `npm run check:contracts`.',
  },
  es: {
    title: 'Contrato de errores de la API',
    intro: 'Todos los errores localizables de la API devuelven JSON con un código estable y un mensaje traducido. La traducción ocurre solo en la frontera de la API; los servicios, la validación y los repositorios devuelven códigos (o `AppError`), no cadenas finales.',
    shapeTitle: 'Formato de respuesta',
    shape: '`code` es la clave estable de `lib/error-codes.js`; `error` es el mensaje localizado (`t(locale, code, params)`). Se permiten campos adicionales cuando hace falta (por ejemplo `setupRequired`, `ad`, `webhookResult`).',
    rulesTitle: 'Reglas de localización',
    rules: [
      'Los servicios y la validación devuelven `{ ok: false, code, params }` o lanzan `AppError(code, params)`.',
      'Las rutas y los manejadores de API traducen los códigos mediante `apiError(locale, code, params, status, extra)` o `apiErrorPayload(locale, code, params)`.',
      'Los códigos de estado/resultado del webhook se localizan con `localizeWebhookStatus` / `localizeWebhookResult` antes de enviarlos al cliente.',
      '`locale` se resuelve desde la cookie `asb_locale`, la cabecera `x-asb-locale`, `Accept-Language` o el idioma por defecto (`en`).',
      'Los textos dinámicos del proveedor (errores de Telegram API, `ad.lastError` guardado, texto de alerta del cron) siguen siendo cadenas dinámicas/saneadas y se describen abajo.',
    ],
    validationTitle: 'Errores de validación (publicidad)',
    validation: 'La validación de publicaciones usa un código estable y un array `errors` con códigos individuales, mientras que `error` contiene los detalles localizados (`{details}`):',
    specialTitle: 'Respuestas especiales y no localizables',
    special: [
      '`ACCESS_UNKNOWN` — `resolveChat` sustituye `code` por `ACCESS_UNKNOWN` ante un fallo de comprobación de acceso (503); `error` se localiza con `api.accessUnknown`.',
      '`POST /api/webhook` es el webhook de Telegram y devuelve texto plano (`forbidden`, `webhook secret is not configured`, `service unavailable`) por diseño; no se localiza. `GET /api/webhook` es un health check JSON.',
      '`POST /api/admin/system/webhook` normaliza un fallo de la API de Telegram como `api.webhook.apiError` (`params.desc` saneado, sin token/URL) y lo devuelve tanto en `error` como en `webhookResult`.',
      'Los errores sin código de `/api/setup` son mensajes saneados de Telegram API (`sanitizeTelegramError`); los errores con código usan `apiError`.',
      '`api.ads.sendError` es una etiqueta de respaldo guardada en `ad.lastError`/resultados de envío, no un código de error de API.',
      '`api.ads.duplicateSkippedAlert` es una etiqueta de alerta para el heartbeat del cron y el panel, no un código de error.',
      '`api.cron.runFailed` y `api.cron.readFailed` localizan fallos del cron; el heartbeat guarda aparte la cadena diagnóstica `error`.',
    ],
    catalogTitle: 'Catálogo de códigos de error',
    codeCol: 'Código',
    msgCol: 'Mensaje (es)',
    sourceLine: 'Fuente de verdad: `lib/error-codes.js`. Guardas de cobertura: `tests/error-codes.test.mjs` y `npm run check:contracts`.',
  },
};

const CODE_BLOCK = '```json\n{\n  "ok": false,\n  "code": "api.admin.invalidId",\n  "error": "Invalid ID «abc». Numeric Telegram IDs are required, one per line or separated by commas."\n}\n```';
const VALIDATION_BLOCK = '```json\n{\n  "ok": false,\n  "code": "api.ads.validationFailed",\n  "errors": ["api.ads.textRequired", "api.ads.photoInvalid"],\n  "error": "Please fix the following: Message text is required. The photo link must start with http:// or https://"\n}\n```';

const escapeCell = (text) => String(text).replace(/\|/g, '\\|');

export function buildApiErrorDoc(locale) {
  const d = L[locale];
  const rows = API_ERROR_CODES.map((code) => `| \`${code}\` | ${escapeCell(t(locale, code))} |`).join('\n');
  return `# ${d.title}

${d.intro}

## ${d.shapeTitle}

${CODE_BLOCK}

${d.shape}

## ${d.rulesTitle}

${d.rules.map((r) => `- ${r}`).join('\n')}

## ${d.validationTitle}

${VALIDATION_BLOCK}

${d.validation}

## ${d.specialTitle}

${d.special.map((r) => `- ${r}`).join('\n')}

## ${d.catalogTitle}

| ${d.codeCol} | ${d.msgCol} |
| --- | --- |
${rows}

${d.sourceLine}
`;
}

export function expectedDocs() {
  return {
    'docs/api-errors.md': buildApiErrorDoc('en'),
    'docs/api-errors.ru.md': buildApiErrorDoc('ru'),
    'docs/api-errors.es.md': buildApiErrorDoc('es'),
  };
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
