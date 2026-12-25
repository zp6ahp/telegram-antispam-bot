# API error contract

All localized API errors return JSON with a stable error code and a translated message. Translation happens only at the API boundary; services, validation and repositories return codes (or `AppError`), not final strings.

## Response shape

```json
{
  "ok": false,
  "code": "api.admin.invalidId",
  "error": "Invalid ID «abc». Numeric Telegram IDs are required, one per line or separated by commas."
}
```

`code` is the stable key from `lib/error-codes.js`; `error` is the localized message (`t(locale, code, params)`). Additional fields are allowed when needed (for example `setupRequired`, `ad`, `webhookResult`).

## Localization rules

- Services and validation return `{ ok: false, code, params }` or throw `AppError(code, params)`.
- Routes and API handlers translate codes via `apiError(locale, code, params, status, extra)` or `apiErrorPayload(locale, code, params)`.
- Webhook status/result codes are localized with `localizeWebhookStatus` / `localizeWebhookResult` before being sent to the client.
- `locale` is resolved from the `asb_locale` cookie, `x-asb-locale` header, `Accept-Language`, or the default locale (`en`).
- Dynamic provider texts (Telegram API errors, stored `ad.lastError`, cron heartbeat alert text) stay dynamic/sanitized strings and are documented below.

## Validation errors (ads)

```json
{
  "ok": false,
  "code": "api.ads.validationFailed",
  "errors": ["api.ads.textRequired", "api.ads.photoInvalid"],
  "error": "Please fix the following: Message text is required. The photo link must start with http:// or https://"
}
```

Ad validation uses one stable code and an `errors` array of individual codes, while `error` contains the localized joined details (`{details}`):

## Special and non-localizable responses

- `ACCESS_UNKNOWN` — `resolveChat` overrides `code` with `ACCESS_UNKNOWN` for a 503 access-check failure; `error` is localized via `api.accessUnknown`.
- `POST /api/webhook` is a Telegram webhook endpoint and returns plain text (`forbidden`, `webhook secret is not configured`, `service unavailable`) by design; it is not localized. `GET /api/webhook` is a JSON health check.
- `/api/setup` non-coded errors are sanitized Telegram API messages (`sanitizeTelegramError`); coded errors use `apiError`.
- `api.ads.sendError` is a fallback label stored in `ad.lastError`/send results, not an API error code.
- `api.ads.duplicateSkippedAlert` is an alert label used in the cron heartbeat and panel, not an error code.
- `api.cron.runFailed` and `api.cron.readFailed` localize cron failures; the heartbeat stores the raw diagnostic `error` string separately.

## Error code catalog

| Code | English message |
| --- | --- |
| `api.unauthorized` | Not authorized. |
| `api.forbidden` | Forbidden. |
| `api.globalOnly` | Available only to bot administrators. |
| `api.adsGlobalOnly` | Only global bot administrators can manage ads. |
| `api.accessUnknown` | Could not verify administrator rights in this chat (Telegram API is temporarily unavailable). Try again later. |
| `api.chatAccessDenied` | No access to this chat. |
| `api.chatNotFound` | Chat not found. |
| `api.invalidChatId` | Invalid chat ID. |
| `api.invalidRequest` | Invalid request. |
| `api.chatIdRequired` | chatId is not specified. |
| `api.chatOrPostIdRequired` | chatId or post id is not specified. |
| `api.expectedJson` | JSON expected. |
| `api.expectedSettingsJson` | JSON with settings expected. |
| `api.postNotFound` | Post not found. |
| `api.savePostFailed` | Could not save the post: {error} |
| `api.deletePostFailed` | Could not delete the post: {error} |
| `api.sendPostFailed` | Could not send the post. |
| `api.saveChatSettingsFailed` | Could not save settings: {error} |
| `api.deleteChatFailed` | Could not delete chat: {error} |
| `api.deleteChatForbidden` | Only bot administrators can remove chats from the list. |
| `api.auth.passwordLoginNotConfiguredTelegram` | Password login is not configured. Open the panel via Telegram: /admin in a private chat with the bot. |
| `api.auth.passwordLoginNotConfiguredSetup` | Password login is not configured. Complete the initial panel setup. |
| `api.auth.tooManyFails` | Too many failed login attempts. Try again in 10 minutes. |
| `api.auth.wrongPassword` | Wrong password. |
| `api.auth.telegramInitDataRequired` | Telegram Mini App initData is required. Open the panel via the button in the bot. |
| `api.auth.tokenNotConfigured` | Bot token is not configured in the panel yet. |
| `api.auth.telegramValidationFailed` | Could not verify Telegram data. Open the panel via the button in the bot. |
| `api.me.setupRequired` | Initial panel setup is required. |
| `api.setup.alreadyDone` | Panel is already configured. Sign in with password. |
| `api.setup.tooMany` | Too many setup attempts. Try again later. |
| `api.setup.disabled` | Initial setup is disabled: set FIRST_RUN_PASSWORD or SETUP_SECRET. |
| `api.setup.invalidCode` | Invalid first-run code. |
| `api.setup.passwordShort` | Password must be at least 8 characters. |
| `api.setup.saveFailed` | Could not save settings. Check the Redis connection. |
| `api.setup.savedRereadFailed` | Settings saved, but config could not be re-read. |
| `api.setup.tokenMissing` | Bot token is not specified — add it in the "Bot settings" section. |
| `api.setup.secretInvalid` | Invalid secret. Pass ?secret=SETUP_SECRET (or Authorization: Bearer <SETUP_SECRET>). The secret is configured in the panel: "Bot settings" → "Setup secret". |
| `api.setup.secretWrong` | Invalid secret. |
| `api.system.readFailed` | Could not read settings. Check the storage connection. |
| `api.system.saveFailed` | Could not save settings. Check the storage connection. |
| `api.system.saveError` | Save error. |
| `api.system.secretsUnreadable` | Saved secrets could not be decrypted. Enter new secrets (token, webhook/setup secrets, password) and save again. |
| `api.system.invalidAppUrl` | Invalid application URL. Example: https://my-bot.vercel.app |
| `api.system.passwordShort` | Password must be at least 8 characters. |
| `api.system.webhookSecretInvalid` | Webhook secret: 8 to 256 characters, Latin letters, digits, "_" and "-" only. |
| `api.system.setupSecretInvalid` | Setup secret: 8 to 256 characters, Latin letters, digits, "_" and "-" only. |
| `api.system.casKeyInvalid` | CAS API key: 8 to 200 characters without spaces. |
| `api.system.tokenFormatInvalid` | Invalid bot token format. Example: 123456789:AA… |
| `api.admin.invalidIds` | Invalid list of administrator IDs. |
| `api.admin.tooManyIds` | Too many IDs — maximum 100. |
| `api.admin.invalidId` | Invalid ID «{item}». Numeric Telegram IDs are required, one per line or separated by commas. |
| `api.admin.invalidIdShort` | Invalid ID «{item}». |
| `api.webhook.tokenFormatExpected` | Invalid token format. Expected a string like 123456789:AA… received from @BotFather. |
| `api.webhook.tokenRejected` | Telegram rejected the token: {desc} |
| `api.webhook.unreachable` | Could not reach the Telegram API to verify the token. Try again. |
| `api.webhook.readSettingsFailed` | Could not read settings. |
| `api.webhook.tokenNotSet` | Bot token is not set. |
| `api.webhook.apiError` | Telegram API: {desc} |
| `api.webhook.statusFetchFailed` | Could not get webhook status from the Telegram API. Check the token and connection. |
| `api.webhook.tokenMissing` | Bot token is not set. Specify it in the panel: "Bot settings" → "Bot token". |
| `api.webhook.appUrlMissing` | Public application URL (APP_URL) is not set. Specify it in the bot settings. |
| `api.webhook.appUrlHttps` | APP_URL must start with https:// — Telegram accepts webhooks only over HTTPS. |
| `api.webhook.secretMissing` | Webhook secret is not set. Generate it and save the bot settings. |
| `api.ads.textRequired` | Message text is required. |
| `api.ads.textTooLong` | Text is too long (maximum 4096 characters). |
| `api.ads.photoInvalid` | The photo link must start with http:// or https:// |
| `api.ads.captionTooLong` | For a photo message, the caption must not exceed 1024 characters. |
| `api.ads.buttonUrlRequired` | Specify a link for the button. |
| `api.ads.buttonTextRequired` | Specify the button text. |
| `api.ads.buttonTextTooLong` | Button text — maximum 64 characters. |
| `api.ads.buttonUrlInvalid` | The button link must start with http:// or https:// |
| `api.ads.dateRequired` | Specify the send date and time. |
| `api.ads.dayRequired` | Select at least one day of the week. |
| `api.ads.intervalInvalid` | Interval — from 1 to 168 hours. |
| `api.ads.validationFailed` | Please fix the following: {details} |
| `api.ads.busy` | Advertising send is already in progress, try again in a few seconds. |
| `api.ads.manualPending` | The previous manual send is not confirmed (result not saved). Check the chat before retrying. |
| `api.cron.readFailed` | Could not read cron status. |
| `api.cron.runFailed` | Cron job failed. Check the logs. |

- `POST /api/admin/system/webhook` normalizes a Telegram API failure into `api.webhook.apiError` (`params.desc` sanitized, no token/URL) and returns it both in the top-level `error` and in `webhookResult`.

Source of truth: `lib/error-codes.js`. Coverage guards: `tests/error-codes.test.mjs` and `npm run check:contracts`.
