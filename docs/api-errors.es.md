# Contrato de errores de la API

Todos los errores localizables de la API devuelven JSON con un código estable y un mensaje traducido. La traducción ocurre solo en la frontera de la API; los servicios, la validación y los repositorios devuelven códigos (o `AppError`), no cadenas finales.

## Formato de respuesta

```json
{
  "ok": false,
  "code": "api.admin.invalidId",
  "error": "Invalid ID «abc». Numeric Telegram IDs are required, one per line or separated by commas."
}
```

`code` es la clave estable de `lib/error-codes.js`; `error` es el mensaje localizado (`t(locale, code, params)`). Se permiten campos adicionales cuando hace falta (por ejemplo `setupRequired`, `ad`, `webhookResult`).

## Reglas de localización

- Los servicios y la validación devuelven `{ ok: false, code, params }` o lanzan `AppError(code, params)`.
- Las rutas y los manejadores de API traducen los códigos mediante `apiError(locale, code, params, status, extra)` o `apiErrorPayload(locale, code, params)`.
- Los códigos de estado/resultado del webhook se localizan con `localizeWebhookStatus` / `localizeWebhookResult` antes de enviarlos al cliente.
- `locale` se resuelve desde la cookie `asb_locale`, la cabecera `x-asb-locale`, `Accept-Language` o el idioma por defecto (`en`).
- Los textos dinámicos del proveedor (errores de Telegram API, `ad.lastError` guardado, texto de alerta del cron) siguen siendo cadenas dinámicas/saneadas y se describen abajo.

## Errores de validación (publicidad)

```json
{
  "ok": false,
  "code": "api.ads.validationFailed",
  "errors": ["api.ads.textRequired", "api.ads.photoInvalid"],
  "error": "Please fix the following: Message text is required. The photo link must start with http:// or https://"
}
```

La validación de publicaciones usa un código estable y un array `errors` con códigos individuales, mientras que `error` contiene los detalles localizados (`{details}`):

## Respuestas especiales y no localizables

- `ACCESS_UNKNOWN` — `resolveChat` sustituye `code` por `ACCESS_UNKNOWN` ante un fallo de comprobación de acceso (503); `error` se localiza con `api.accessUnknown`.
- `POST /api/webhook` es el webhook de Telegram y devuelve texto plano (`forbidden`, `webhook secret is not configured`, `service unavailable`) por diseño; no se localiza. `GET /api/webhook` es un health check JSON.
- `POST /api/admin/system/webhook` normaliza un fallo de la API de Telegram como `api.webhook.apiError` (`params.desc` saneado, sin token/URL) y lo devuelve tanto en `error` como en `webhookResult`.
- Los errores sin código de `/api/setup` son mensajes saneados de Telegram API (`sanitizeTelegramError`); los errores con código usan `apiError`.
- `api.ads.sendError` es una etiqueta de respaldo guardada en `ad.lastError`/resultados de envío, no un código de error de API.
- `api.ads.duplicateSkippedAlert` es una etiqueta de alerta para el heartbeat del cron y el panel, no un código de error.
- `api.cron.runFailed` y `api.cron.readFailed` localizan fallos del cron; el heartbeat guarda aparte la cadena diagnóstica `error`.

## Catálogo de códigos de error

| Código | Mensaje (es) |
| --- | --- |
| `api.unauthorized` | No autorizado. |
| `api.forbidden` | Prohibido. |
| `api.globalOnly` | Disponible solo para administradores del bot. |
| `api.adsGlobalOnly` | Solo los administradores globales del bot pueden gestionar la publicidad. |
| `api.accessUnknown` | No se pudieron comprobar los derechos de administrador en este chat (la API de Telegram no está disponible temporalmente). Inténtalo más tarde. |
| `api.chatAccessDenied` | No tienes acceso a este chat. |
| `api.chatNotFound` | Chat no encontrado. |
| `api.invalidChatId` | ID de chat no válido. |
| `api.invalidRequest` | Solicitud no válida. |
| `api.chatIdRequired` | No se indicó chatId. |
| `api.chatOrPostIdRequired` | No se indicó chatId ni el id de la publicación. |
| `api.expectedJson` | Se espera JSON. |
| `api.expectedSettingsJson` | Se espera JSON con los ajustes. |
| `api.postNotFound` | Publicación no encontrada. |
| `api.savePostFailed` | No se pudo guardar la publicación: {error} |
| `api.deletePostFailed` | No se pudo eliminar la publicación: {error} |
| `api.sendPostFailed` | No se pudo enviar la publicación. |
| `api.saveChatSettingsFailed` | No se pudieron guardar los ajustes: {error} |
| `api.deleteChatFailed` | No se pudo eliminar el chat: {error} |
| `api.deleteChatForbidden` | Solo los administradores del bot pueden eliminar chats de la lista. |
| `api.auth.passwordLoginNotConfiguredTelegram` | El acceso por contraseña no está configurado. Abre el panel mediante Telegram: /admin en el chat privado con el bot. |
| `api.auth.passwordLoginNotConfiguredSetup` | El acceso por contraseña no está configurado. Completa la configuración inicial del panel. |
| `api.auth.tooManyFails` | Demasiados intentos fallidos de acceso. Inténtalo de nuevo en 10 minutos. |
| `api.auth.wrongPassword` | Contraseña incorrecta. |
| `api.auth.telegramInitDataRequired` | Se necesita initData de Telegram Mini App. Abre el panel mediante el botón del bot. |
| `api.auth.tokenNotConfigured` | El token del bot aún no está configurado en el panel. |
| `api.auth.telegramValidationFailed` | No se pudieron verificar los datos de Telegram. Abre el panel mediante el botón del bot. |
| `api.me.setupRequired` | Se requiere la configuración inicial del panel. |
| `api.setup.alreadyDone` | El panel ya está configurado. Inicia sesión con contraseña. |
| `api.setup.tooMany` | Demasiados intentos de configuración. Inténtalo más tarde. |
| `api.setup.disabled` | La configuración inicial está desactivada: define FIRST_RUN_PASSWORD o SETUP_SECRET. |
| `api.setup.invalidCode` | Código de primer acceso incorrecto. |
| `api.setup.passwordShort` | La contraseña debe tener al menos 8 caracteres. |
| `api.setup.saveFailed` | No se pudieron guardar los ajustes. Comprueba la conexión con Redis. |
| `api.setup.savedRereadFailed` | Ajustes guardados, pero no se pudo volver a leer la configuración. |
| `api.setup.tokenMissing` | Token del bot no indicado — añádelo en la sección «Ajustes del bot». |
| `api.setup.secretInvalid` | Secreto incorrecto. Pasa ?secret=SETUP_SECRET (o Authorization: Bearer <SETUP_SECRET>). El secreto se configura en el panel: «Ajustes del bot» → «Secreto de configuración». |
| `api.setup.secretWrong` | Secreto incorrecto. |
| `api.system.readFailed` | No se pudieron leer los ajustes. Comprueba la conexión del almacenamiento. |
| `api.system.saveFailed` | No se pudieron guardar los ajustes. Comprueba la conexión del almacenamiento. |
| `api.system.saveError` | Error al guardar. |
| `api.system.secretsUnreadable` | No se pudieron descifrar los secretos guardados. Introduce nuevos secretos (token, secretos del webhook/configuración, contraseña) y guarda de nuevo. |
| `api.system.invalidAppUrl` | URL de aplicación no válida. Ejemplo: https://my-bot.vercel.app |
| `api.system.passwordShort` | La contraseña debe tener al menos 8 caracteres. |
| `api.system.webhookSecretInvalid` | Secreto del webhook: de 8 a 256 caracteres, solo letras latinas, dígitos, «_» y «-». |
| `api.system.setupSecretInvalid` | Secreto de configuración: de 8 a 256 caracteres, solo letras latinas, dígitos, «_» y «-». |
| `api.system.casKeyInvalid` | CAS API key: de 8 a 200 caracteres sin espacios. |
| `api.system.tokenFormatInvalid` | Formato de token del bot no válido. Ejemplo: 123456789:AA… |
| `api.admin.invalidIds` | Lista de IDs de administradores no válida. |
| `api.admin.tooManyIds` | Demasiados IDs — máximo 100. |
| `api.admin.invalidId` | ID «{item}» no válido. Se necesitan IDs numéricos de Telegram, uno por línea o separados por comas. |
| `api.admin.invalidIdShort` | ID «{item}» no válido. |
| `api.webhook.tokenFormatExpected` | Formato de token no válido. Se espera una cadena como 123456789:AA… obtenida de @BotFather. |
| `api.webhook.tokenRejected` | Telegram rechazó el token: {desc} |
| `api.webhook.unreachable` | No se pudo conectar con la API de Telegram para verificar el token. Inténtalo de nuevo. |
| `api.webhook.readSettingsFailed` | No se pudieron leer los ajustes. |
| `api.webhook.tokenNotSet` | Token del bot no definido. |
| `api.webhook.apiError` | Telegram API: {desc} |
| `api.webhook.statusFetchFailed` | No se pudo obtener el estado del webhook de la API de Telegram. Comprueba el token y la conexión. |
| `api.webhook.tokenMissing` | Token del bot no definido. Indícalo en el panel: «Ajustes del bot» → «Token del bot». |
| `api.webhook.appUrlMissing` | URL pública de la aplicación (APP_URL) no definida. Indícala en los ajustes del bot. |
| `api.webhook.appUrlHttps` | APP_URL debe empezar por https:// — Telegram acepta webhooks solo por HTTPS. |
| `api.webhook.secretMissing` | El secreto del webhook no está definido. Genéralo y guarda los ajustes del bot. |
| `api.ads.textRequired` | El texto del mensaje es obligatorio. |
| `api.ads.textTooLong` | El texto es demasiado largo (máximo 4096 caracteres). |
| `api.ads.photoInvalid` | El enlace de la foto debe empezar por http:// o https:// |
| `api.ads.captionTooLong` | Para un mensaje con foto, la descripción no debe superar 1024 caracteres. |
| `api.ads.buttonUrlRequired` | Indica un enlace para el botón. |
| `api.ads.buttonTextRequired` | Indica el texto del botón. |
| `api.ads.buttonTextTooLong` | Texto del botón — máximo 64 caracteres. |
| `api.ads.buttonUrlInvalid` | El enlace del botón debe empezar por http:// o https:// |
| `api.ads.dateRequired` | Indica la fecha y hora de envío. |
| `api.ads.dayRequired` | Selecciona al menos un día de la semana. |
| `api.ads.intervalInvalid` | Intervalo — de 1 a 168 horas. |
| `api.ads.validationFailed` | Corrige lo siguiente: {details} |
| `api.ads.busy` | Ya se está enviando publicidad, inténtalo de nuevo en unos segundos. |
| `api.ads.manualPending` | El envío manual anterior no está confirmado (resultado no guardado). Comprueba el chat antes de reintentar. |
| `api.cron.readFailed` | No se pudo leer el estado del cron. |
| `api.cron.runFailed` | El cron falló. Revisa los registros. |

Fuente de verdad: `lib/error-codes.js`. Guardas de cobertura: `tests/error-codes.test.mjs` y `npm run check:contracts`.
