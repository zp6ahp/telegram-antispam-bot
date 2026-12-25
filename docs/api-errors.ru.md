# Контракт ошибок API

Все локализуемые ошибки API возвращают JSON со стабильным кодом и переведённым сообщением. Перевод выполняется только на границе API; сервисы, валидация и репозитории возвращают коды (или `AppError`), а не готовые строки.

## Формат ответа

```json
{
  "ok": false,
  "code": "api.admin.invalidId",
  "error": "Invalid ID «abc». Numeric Telegram IDs are required, one per line or separated by commas."
}
```

`code` — стабильный ключ из `lib/error-codes.js`; `error` — локализованное сообщение (`t(locale, code, params)`). Дополнительные поля допустимы при необходимости (например, `setupRequired`, `ad`, `webhookResult`).

## Правила локализации

- Сервисы и валидация возвращают `{ ok: false, code, params }` или бросают `AppError(code, params)`.
- Маршруты и обработчики API переводят коды через `apiError(locale, code, params, status, extra)` или `apiErrorPayload(locale, code, params)`.
- Коды статуса/результата вебхука локализуются через `localizeWebhookStatus` / `localizeWebhookResult` перед отправкой клиенту.
- `locale` определяется из cookie `asb_locale`, заголовка `x-asb-locale`, `Accept-Language` или локали по умолчанию (`en`).
- Динамические тексты провайдера (ошибки Telegram API, сохранённый `ad.lastError`, текст алерта cron) остаются динамическими/санитизированными строками и описаны ниже.

## Ошибки валидации (реклама)

```json
{
  "ok": false,
  "code": "api.ads.validationFailed",
  "errors": ["api.ads.textRequired", "api.ads.photoInvalid"],
  "error": "Please fix the following: Message text is required. The photo link must start with http:// or https://"
}
```

Валидация рекламы использует один стабильный код и массив `errors` из отдельных кодов, а `error` содержит локализованные детали (`{details}`):

## Особые и нелокализуемые ответы

- `ACCESS_UNKNOWN` — `resolveChat` подменяет `code` на `ACCESS_UNKNOWN` при ошибке проверки доступа (503); `error` локализуется через `api.accessUnknown`.
- `POST /api/webhook` — эндпоинт вебхука Telegram, по дизайну возвращает plain text (`forbidden`, `webhook secret is not configured`, `service unavailable`) и не локализуется. `GET /api/webhook` — JSON health-check.
- Некодированные ошибки `/api/setup` — санитизированные сообщения Telegram API (`sanitizeTelegramError`); кодированные ошибки используют `apiError`.
- `api.ads.sendError` — запасная подпись, сохраняемая в `ad.lastError`/результатах отправки, а не код ошибки API.
- `api.ads.duplicateSkippedAlert` — текст алерта для heartbeat cron и панели, а не код ошибки.
- `api.cron.runFailed` и `api.cron.readFailed` локализуют ошибки cron; heartbeat отдельно сохраняет сырую диагностическую строку `error`.

## Каталог кодов ошибок

| Код | Сообщение (ru) |
| --- | --- |
| `api.unauthorized` | Не авторизован. |
| `api.forbidden` | Доступ запрещён. |
| `api.globalOnly` | Доступно только администраторам бота. |
| `api.adsGlobalOnly` | Рекламой могут управлять только глобальные администраторы бота. |
| `api.accessUnknown` | Не удалось проверить права администратора в этом чате (Telegram API временно недоступен). Попробуйте позже. |
| `api.chatAccessDenied` | Нет доступа к этому чату. |
| `api.chatNotFound` | Чат не найден. |
| `api.invalidChatId` | Некорректный ID чата. |
| `api.invalidRequest` | Некорректный запрос. |
| `api.chatIdRequired` | Не указан chatId. |
| `api.chatOrPostIdRequired` | Не указан chatId или id поста. |
| `api.expectedJson` | Ожидается JSON. |
| `api.expectedSettingsJson` | Ожидается JSON с настройками. |
| `api.postNotFound` | Пост не найден. |
| `api.savePostFailed` | Не удалось сохранить пост: {error} |
| `api.deletePostFailed` | Не удалось удалить пост: {error} |
| `api.sendPostFailed` | Не удалось отправить пост. |
| `api.saveChatSettingsFailed` | Не удалось сохранить настройки: {error} |
| `api.deleteChatFailed` | Не удалось удалить чат: {error} |
| `api.deleteChatForbidden` | Удалять чаты из списка могут только администраторы бота. |
| `api.auth.passwordLoginNotConfiguredTelegram` | Вход по паролю не настроен. Откройте панель через Telegram: /admin в личном чате с ботом. |
| `api.auth.passwordLoginNotConfiguredSetup` | Вход по паролю не настроен. Выполните первичную настройку панели. |
| `api.auth.tooManyFails` | Слишком много неудачных попыток входа. Попробуйте через 10 минут. |
| `api.auth.wrongPassword` | Неверный пароль. |
| `api.auth.telegramInitDataRequired` | Нужен initData Telegram Mini App. Откройте панель через кнопку в боте. |
| `api.auth.tokenNotConfigured` | Токен бота ещё не настроен в панели. |
| `api.auth.telegramValidationFailed` | Не удалось проверить данные Telegram. Откройте панель через кнопку в боте. |
| `api.me.setupRequired` | Требуется первичная настройка панели. |
| `api.setup.alreadyDone` | Панель уже настроена. Войдите с паролем. |
| `api.setup.tooMany` | Слишком много попыток настройки. Повторите позже. |
| `api.setup.disabled` | Первичная настройка отключена: задайте FIRST_RUN_PASSWORD или SETUP_SECRET. |
| `api.setup.invalidCode` | Неверный код первого входа. |
| `api.setup.passwordShort` | Пароль должен быть не короче 8 символов. |
| `api.setup.saveFailed` | Не удалось сохранить настройки. Проверьте подключение Redis. |
| `api.setup.savedRereadFailed` | Настройки сохранены, но не удалось перечитать конфигурацию. |
| `api.setup.tokenMissing` | Токен бота не указан — добавьте его в разделе «Настройки бота». |
| `api.setup.secretInvalid` | Неверный секрет. Передайте ?secret=SETUP_SECRET (или Authorization: Bearer <SETUP_SECRET>). Секрет настраивается в админке: «Настройки бота» → «Секрет настройки». |
| `api.setup.secretWrong` | Неверный секрет. |
| `api.system.readFailed` | Не удалось прочитать настройки. Проверьте подключение хранилища. |
| `api.system.saveFailed` | Не удалось сохранить настройки. Проверьте подключение хранилища. |
| `api.system.saveError` | Ошибка сохранения. |
| `api.system.secretsUnreadable` | Сохранённые секреты не удалось расшифровать. Введите новые секреты (токен, секреты вебхука/настройки, пароль) и сохраните ещё раз. |
| `api.system.invalidAppUrl` | Некорректный адрес приложения. Пример: https://my-bot.vercel.app |
| `api.system.passwordShort` | Пароль должен быть не короче 8 символов. |
| `api.system.webhookSecretInvalid` | Секрет вебхука: от 8 до 256 символов, только латиница, цифры, «_» и «-». |
| `api.system.setupSecretInvalid` | Секрет настройки: от 8 до 256 символов, только латиница, цифры, «_» и «-». |
| `api.system.casKeyInvalid` | CAS API key: от 8 до 200 символов без пробелов. |
| `api.system.tokenFormatInvalid` | Неверный формат токена бота. Пример: 123456789:AA… |
| `api.admin.invalidIds` | Некорректный список ID администраторов. |
| `api.admin.tooManyIds` | Слишком много ID — максимум 100. |
| `api.admin.invalidId` | Некорректный ID «{item}». Нужны числовые Telegram ID, по одному в строке или через запятую. |
| `api.admin.invalidIdShort` | Некорректный ID «{item}». |
| `api.webhook.tokenFormatExpected` | Неверный формат токена. Ожидается строка вида 123456789:AA…, полученная у @BotFather. |
| `api.webhook.tokenRejected` | Telegram отклонил токен: {desc} |
| `api.webhook.unreachable` | Не удалось связаться с Telegram API для проверки токена. Попробуйте ещё раз. |
| `api.webhook.readSettingsFailed` | Не удалось прочитать настройки. |
| `api.webhook.tokenNotSet` | Токен бота не задан. |
| `api.webhook.apiError` | Telegram API: {desc} |
| `api.webhook.statusFetchFailed` | Не удалось получить статус вебхука из Telegram API. Проверьте токен и подключение. |
| `api.webhook.tokenMissing` | Токен бота не задан. Укажите его в админке: «Настройки бота» → «Токен бота». |
| `api.webhook.appUrlMissing` | Не задан публичный адрес приложения (APP_URL). Укажите его в настройках бота. |
| `api.webhook.appUrlHttps` | APP_URL должен начинаться с https:// — Telegram принимает вебхуки только по HTTPS. |
| `api.webhook.secretMissing` | Секрет вебхука не задан. Сгенерируйте его и сохраните настройки бота. |
| `api.ads.textRequired` | Текст сообщения обязателен. |
| `api.ads.textTooLong` | Текст слишком длинный (максимум 4096 символов). |
| `api.ads.photoInvalid` | Ссылка на фото должна начинаться с http:// или https:// |
| `api.ads.captionTooLong` | Для сообщения с фото подпись не длиннее 1024 символов. |
| `api.ads.buttonUrlRequired` | Укажите ссылку для кнопки. |
| `api.ads.buttonTextRequired` | Укажите текст кнопки. |
| `api.ads.buttonTextTooLong` | Текст кнопки — максимум 64 символа. |
| `api.ads.buttonUrlInvalid` | Ссылка кнопки должна начинаться с http:// или https:// |
| `api.ads.dateRequired` | Укажите дату и время отправки. |
| `api.ads.dayRequired` | Выберите хотя бы один день недели. |
| `api.ads.intervalInvalid` | Интервал — от 1 до 168 часов. |
| `api.ads.validationFailed` | Исправьте следующие ошибки: {details} |
| `api.ads.busy` | Сейчас выполняется отправка рекламы, попробуйте через несколько секунд. |
| `api.ads.manualPending` | Предыдущая ручная отправка не подтверждена (результат не сохранён). Проверьте чат перед повтором. |
| `api.cron.readFailed` | Не удалось прочитать статус cron. |
| `api.cron.runFailed` | Ошибка выполнения cron. Проверьте логи. |

- `POST /api/admin/system/webhook` нормализует ошибку Telegram API в `api.webhook.apiError` (`params.desc` санитизирован, без токена/URL) и возвращает её и в верхнеуровневом `error`, и в `webhookResult`.

Source of truth: `lib/error-codes.js`. Coverage guards: `tests/error-codes.test.mjs` and `npm run check:contracts`.
