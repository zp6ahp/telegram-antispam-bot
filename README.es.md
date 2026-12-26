# 🛡️ Telegram AntiSpam Bot

[English](README.md) | [Русский](README.ru.md) | **Español**

Un bot de moderación de Telegram completo con panel de administración web. Se despliega en Vercel
desde GitHub, guarda la configuración en Upstash Redis (Vercel KV), y el panel de administración se abre como una
Telegram Mini App directamente desde el chat del bot (o en el navegador con contraseña).

**El token del bot, los secretos, los administradores, la contraseña y la URL de la aplicación se configuran
directamente en el panel** — no hace falta escribirlos en el código ni editar manualmente las variables de entorno
de Vercel. El token del bot es de solo escritura: el servidor lo acepta, lo cifra y nunca
lo devuelve al panel, a la API ni a los registros.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fzp6ahp%2Ftelegram-antispam-bot&env=UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN&envDescription=Upstash%20Redis%20REST%20URL%20and%20token)

> Las etiquetas de la interfaz se muestran en español con la etiqueta original en ruso entre «comillas»,
> porque la interfaz web actual está en ruso.

## Funcionalidades

- **Configuración desde el panel** — token del bot, secretos, `APP_URL`, lista de administradores y
  contraseña de acceso se definen en la pestaña **Bot y acceso** («Бот и доступ»). El token se verifica con
  `getMe`, se cifra (AES-256-GCM) y no se muestra en ningún sitio tras guardarlo.
- **Primer arranque con código** — el asistente de `/admin` pide primero el
  **código de primer acceso** (`2468` por defecto en local; en producción se requiere `FIRST_RUN_PASSWORD`/`SETUP_SECRET`)
  y solo después crea la contraseña del administrador; el token del bot se puede pegar de inmediato y el webhook
  se configurará automáticamente. Dos solicitudes simultáneas no pueden reclamar el panel (el `SET NX` atómico en Redis
  lo impide).
- **Filtro de enlaces** — `http(s)://`, dominios sin protocolo, `www.`, enlaces de invitación
  `t.me/+…`, correo electrónico y (opcionalmente) `@username`. Lista blanca de dominios con subdominios.
- **Palabras prohibidas** — palabras/frases normales (búsqueda de subcadena para formas de palabra) o
  expresiones regulares. El texto se normaliza: los caracteres latinos parecidos (`a`, `e`, `o`, `p`, `c`…),
  `ё`, las letras ucranianas y los caracteres de ancho cero no ayudan a saltarse el filtro.
- **Antiflood** — N mensajes en M segundos; **duplicados** — el mismo texto repetido K veces.
- **MAYÚSCULAS** — porcentaje de letras mayúsculas; **spam de emojis** — más de N emojis en un mensaje.
- **Reenvíos de canales** — eliminación de reenvíos publicitarios.
- **Mensajes enviados como canales** — si un miembro escribe como su propio canal
  (`sender_chat` no es igual al chat), el mensaje se elimina y el canal se bloquea con
  `banChatSenderChat` (los administradores anónimos y las publicaciones automáticas del canal vinculado no se tocan).
- **Bases externas de spam** — comprobación paralela de los nuevos miembros en **CAS**
  (Combot Anti-Spam, base mundial; requiere una API key gratuita) y **LOLS** (@LolsBot,
  base en ruso, sin key) al entrar en el chat y en el sandbox; tiempo de espera de 1,8 s,
  caché en Redis de 1–60 minutos, fail-open si la API no está disponible.
- **Sandbox para nuevos usuarios** — tras entrar y pasar el captcha, el participante se considera no verificado hasta que
  envíe N mensajes «limpios» (3 por defecto): nueva comprobación en las bases, prohibición de enlaces/@menciones/emojis premium (entities), reenvíos, mensajes largos,
  notas de voz/círculos/contactos/encuestas, comprobación del bio en busca de enlace + palabra prohibida. Después
  pasa a ser de confianza y solo se le aplican los filtros normales.
- **Captcha para nuevos usuarios** — botón «No soy un robot» o «pulsa el emoji correcto»;
  hasta superar la verificación no puede escribir. Si no la supera a tiempo — kick, ban
  o simplemente retirada de las restricciones.
- **Advertencias** — automáticas y manuales; al alcanzar el límite el bot aplica
  el castigo configurado (mute / kick / ban); las advertencias caducan a los N días.
- **Acciones ante infracciones** — eliminar, advertir, silenciar, expulsar, banear.
- **Comandos de moderación** — ban, desbaneo, kick, mute, quitar mute, advertencias, limpieza del chat,
  fijar mensajes, reglas del chat.
- **Denuncias** — `/report` respondiendo a un mensaje; las denuncias y todas las acciones llegan
  al canal de registros configurado y al registro del panel.
- **Panel web de administración** — estadísticas, gráfico de actividad de 7 días, todos los ajustes de filtros,
  captcha, bienvenida y reglas, registro de los últimos 100 eventos, estado del webhook.
- **Página pública de reglas** — `/rules/<id_del_chat>`.
- **Publicaciones publicitarias programadas** (solo administradores globales) — pestaña **Publicidad** («Реклама»):
  texto (HTML), foto por URL, botón de enlace, fijar mensaje, envío silencioso,
  autoeliminación a los N minutos; programación una vez / diaria / por días de la semana /
  cada N horas con zona horaria; pausar/reanudar, «Enviar ahora»,
  estadísticas. La ejecución programada usa `/api/cron/ads` (cron-job.org cada minuto).
- **PWA para móvil** — el panel se instala como aplicación (icono en la pantalla de inicio,
  modo a pantalla completa, tema oscuro, diseño seguro para el notch); en Android/Chrome aparece el botón
  «Instalar aplicación», en iPhone — «Compartir → Añadir a pantalla de inicio».
- **Tres idiomas de interfaz** — English (por defecto), Русский, Español. El panel de
  administración tiene un desplegable compacto `EN / ES / RU` en la cabecera y en las pantallas de
  acceso/configuración (preferencia del navegador, inglés por defecto), y cada chat tiene su propio
  idioma de interfaz para los mensajes del bot, las notificaciones, la página pública de reglas y las
  plantillas predeterminadas de reglas/bienvenida. Los chats nuevos usan inglés por defecto; los
  existentes conservan el ruso. Las palabras prohibidas siguen siendo una única lista compartida y no
  cambian con el idioma de la interfaz; las reglas/bienvenida personalizadas nunca se sobrescriben.

## Stack tecnológico

- [Next.js 16](https://nextjs.org/) (App Router, TypeScript) + [Valibot](https://valibot.dev/) — frontend del panel y API.
- [grammY](https://grammy.dev/) — Telegram Bot API.
- [Upstash Redis REST](https://upstash.com/) / Vercel KV — almacenamiento de configuración,
  ajustes de chats, estadísticas, registros, captchas y contadores antiflood.
- Vercel — alojamiento de funciones serverless y de la aplicación web.

Sin Redis (en local) se usa un almacén en memoria del proceso — cómodo para desarrollo,
pero en Vercel sin Redis los datos no se conservan entre solicitudes. Las claves de Redis REST
(`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` o `KV_REST_API_URL` /
`KV_REST_API_TOKEN`) son las únicas variables de entorno obligatorias: no se pueden
guardar en el propio Redis.

## Estructura del proyecto

Todos los módulos de `app/`, `components/`, `lib/` y `types/` están en TypeScript (`.ts`/`.tsx`); las pruebas y los scripts CLI siguen en `.mjs`. El árbol siguiente conserva nombres `.js` por brevedad.

```
app/
  api/
    webhook/route.js          endpoint POST de actualizaciones de Telegram (+ verificación de secret_token)
    setup/route.js            instalación/eliminación del webhook con el secreto de configuración
    setup/init/route.js       configuración inicial del panel (propietario, contraseña, token)
    cron/route.js             limpieza externa opcional de captchas caducados
    auth/…                    acceso (Telegram Mini App, contraseña, salida, /me)
    admin/chats/…             API de chats y ajustes del chat
    admin/system/…            metadatos del sistema, guardado de secretos, webhook (handlers.js; estado de cron — system/cron/route.js)
    admin/ads/…               API de publicaciones publicitarias (route.js fino → lib/ads/api-handlers.js)
  admin/page.js               página del panel de administración
  rules/[chatId]/page.js      página pública de reglas del chat
app/styles/                   módulos CSS (base, layout, buttons, forms, toggles, login, pwa, sidebar, topbar, navigation, ads, format-toolbar, settings, system, cards, logs, feedback, rules, responsive)
components/
  AdminApp.js                 contenedor del panel (lógica extraída a admin/useAdmin*.js)
  i18n/                       I18nProvider, LanguageSwitcher (desplegable compacto EN/ES/RU)
  admin/                      Sidebar, Topbar, Navigation, AdminMain, AdminContent, AdminAlerts, AdminFallback, AdminHeader, AdminToast, AdminShell, useAdminApp, useAdminShellState, useAdminActions, useSystemSettings, useSystemActions, systemDraft, systemApi, useAdminAuth, useAdminSessionActions, useAdminInit, useAdminChats, useChatActions, useAdminSave, useAdminNavigation
  settings/                   tarjetas y pestañas de ajustes del chat (STOP, Nuevos, Reglas, Advertencias)
  setup/                      SetupForm, PasswordFields, AdminIdsField, BotTokenField, SetupCodeField, setupValidation
  system/                     tarjetas de la sección «Bot y acceso» (token, secretos, CronCard/useCronStatus, WebhookCard/WebhookStatus, acceso)
  ads/                        AdsTab, AdEditor, ScheduleFields, AdCard, FormattedTextEditor, formatText, useAds, useAdActions, adsApi, adsFormat, adsSerialize
  apiRequest.js               cliente JSON común de la API del panel (fetch + gestión de errores de red)
  overview/                   StatsGrid, OverviewToggles (partes de OverviewTab)
  OverviewTab.js, LogsTab.js, LoginScreen.js, SetupScreen.js, ui.js, PwaRegister.js
public/
  manifest.webmanifest        manifiesto PWA (icono en la pantalla de inicio, modo standalone)
  sw.js                       service worker (shell y estáticos; no cachea la API)
  icons/                      iconos 192/512/maskable/apple-touch-icon
lib/
  config.js                   fachada: lib/config/{env,validation,crypto,password} (env, AES-256-GCM, scrypt, validación)
  runtime-config.js           fachada: lib/runtime-config/{doc,effective,public-info,init,update} (+ setup.js como re-export)
  i18n/                       core.js (resolución de idioma + fábrica de t), client.js (solo UI: common+panel), index.js (servidor completo: common+panel+bot+api), server.js; messages/{common,bot,api}.js + messages/panel/{app,auth,shell,overview,settings,system,ads}.js + messages/panel/settings/{stop,newbies,rules}.js — diccionarios en/ru/es
  errors.js                   AppError, errorCode, localizeError — errores de servidor por códigos traducidos en la frontera de la API
  http.js                     NO_STORE y lectura segura del cuerpo JSON
  api-response.js             apiError(locale, code, params, status, extra) — respuesta única de error de API con traducción del código (code + error, no-store)
  api-auth.js                 comprobaciones comunes de la API
  api/chat-access.js          resolveChat: sesión + ID de chat + acceso para /api/admin/chats/:id
  system-service.js           fachada: lib/system-service/{patch,webhook}
  cron/run-captcha-cron.js    procesa captchas caducados por chat con aislamiento de errores
  rate-limit.js               IP y contadores de intentos para login/setup
  async.js                    mapLimit — paralelismo limitado (comprobación de acceso a chats)
  backoff.js                  retardo exponencial de reintentos (publicidad, captcha)
  setup/                      validation.js y complete.js para la configuración inicial
  bot.js                      punto de entrada getBot/handleUpdate
  bot/                        join, events/ (captcha-callback, chat-lifecycle, member-join, messages), messages/ (service, captcha-gate, moderation, migration, channel-sender, sandbox), helpers/ (targets, replies, panel, actions), commands/ (general, help, info, reports, warnings, moderation→punish→ban/mute, message-actions)
  moderation.js               fachada: lib/moderation/{text-analysis,punishments,warnings,filters,violation-notice,apply-violation,event-log}
  moderation/text/            normalize, links, stopwords, content
  captcha.js                  fachada: lib/captcha/{store,create,keyboard,restore-retry,callback,expiry,notify,retry-policy,cleanup-cache,metrics,lazy-cleanup,cleanup} + welcome.js
  spamdb.js                   fachada: lib/spamdb/{clients,cache,check}
  sandbox.js                  fachada: lib/sandbox/{trust,analyze,analyze-message,analyze-bio}
  ads.js                      fachada: lib/ads/{schedule,repository,sender,lock,keys,cron-heartbeat}
  ads/time.js, validation.js  programación/zonas horarias y validación de publicaciones
  ads/delivery.js, deletions.js, manual-send.js, runner.js, process-chat.js, process-ad.js, api-handlers.js, result.js, send-state.js, inflight-admin.js  envío, cola de eliminaciones, envío manual, procesamiento de chats/publicaciones, manejadores de API, resultado, idempotencia, análisis de inFlight
  ads/send-state.js           claves idempotentes y resultados de envío (message_id/error) para cron y envío manual
  auth.js                     fachada: lib/auth/{session,session-token,session-revoke,telegram,access,secrets}
  telegram.js                 fachada: lib/telegram/{api,member-cache,permissions}
  webhook-setup.js            fachada: lib/webhook-setup/{constants,api,apply}
  store.js                    fachada: lib/store/{memory,redis,primitives→kv/cas/scan/sets,locks,json}; cas-check.js — health-check de Lua EVAL
  chatdata.js                 fachada: lib/chatdata/{info,remove,migrate,migration-marker,migration-snapshot,migration-steps,migration-rollback,migration-recover,chat-keys,ad-deletions,stats,logs,warns}
  settings.js                 fachada: lib/settings/{constants,sanitize}
  settings/sanitize.js        fachada: primitives, normalize, sanitize-settings, merge
  settings/templates.js       plantillas predeterminadas de reglas/bienvenida, detección y cambio al cambiar el idioma del chat
  stats.js                    estadísticas del chat y contadores diarios
docs/
  redis-cas-check.md          instrucciones y estado de la comprobación Lua EVAL/CAS en Redis real (en / ru / es: redis-cas-check.md, .ru.md, .es.md)
  api-errors.md               contrato de errores de la API, reglas de localización, respuestas no localizables y catálogo completo de códigos (en / ru / es: api-errors.md, .ru.md, .es.md)
scripts/
  set-webhook.mjs             instala el webhook desde la terminal (npm run setup; requiere el secreto del webhook)
  check-redis-cas.mjs         comprueba el soporte de Lua EVAL y CAS atómico en Redis (npm run check:redis-cas)
  recover-migration.mjs       reintenta el rollback de migración con el marcador rollbackIncomplete (npm run recover-migration -- <oldChatId>)
  ads-inflight.mjs            diagnóstico/reset de marcadores inFlight/manualInFlight atascados (npm run ads:inflight)
  load-env.mjs                carga .env.local/.env para scripts CLI
  check-contracts.mjs         comprobación tras el build: códigos en diccionarios, escaneo de fuentes, docs api-errors y bundle cliente (npm run check:contracts)
  build-api-errors.mjs        genera/comprueba docs/api-errors{.md,.ru.md,.es.md} desde lib/error-codes.ts, diccionarios y plantillas (npm run docs:errors[:check])
  api-errors-templates/       plantillas markdown por idioma para el generador de docs de errores de API
  lib/error-code-scan.mjs     escáner común de fuentes y comprobaciones de docs/catálogo para check-contracts y tests/error-codes.test.mjs
  check-scope.cjs             comprobación estática de imports/variables + Biome noExplicitAny para TS (npm run lint)
tests/                        autotests node --test (npm test; componentes JSX mediante tests/jsx-loader.mjs; tests interactivos de UI divididos en tests/ui-interactive-{admin,admin-hooks,ads,setup,i18n,webhook}.test.mjs; tests de errores de rutas en tests/api-route-errors*.test.mjs)
e2e/                          smoke tests de Playwright: admin-auth.spec.mjs (asistente/código incorrecto + idioma, login/contraseña incorrecta/429, sesión revocada/caducada) y admin-settings.spec.mjs (guardar/webhook con sembrado independiente vía setup API), más móvil Chromium + WebKit iPhone 13; API falsa de Telegram + helpers.mjs
e2e/fake-telegram-server.mjs  API falsa de Telegram Bot controlable (errores, /state, /reset)
playwright.config.mjs         configuración de Playwright: proyectos escritorio, Pixel 7 móvil Chromium e iPhone 13 WebKit, cada uno con su propio next start limpio + API falsa de Telegram (npm run test:e2e)
tsconfig.json, types/         tsc --noEmit (strict) para lib/, app/, components/ — TypeScript (.ts/.tsx), esquemas Valibot (Settings/ConfigDoc/Ad), tipos modulares types/domain.ts y types/ui.ts, declaraciones globalThis/Window, contratos apiError/AppError/auth; npm run typecheck
```

## Inicio rápido: GitHub → Vercel

### 1. Crea un bot en Telegram

1. Escribe a [@BotFather](https://t.me/BotFather) → `/newbot` → obtén el **token**
   (se necesitará en el paso 5; no hace falta ponerlo en el código ni en env).
2. Desactiva el modo privacidad para que el bot vea todos los mensajes del grupo:
   `/mybots` → elige el bot → **Bot Settings** → **Group Privacy** → **Turn off**
   (o simplemente haz al bot administrador del grupo — los administradores reciben todos los mensajes).

### 2. Conecta el almacenamiento

Crea una base **Upstash Redis** gratuita:

- Opción A: [console.upstash.com](https://console.upstash.com) → crea un Redis → copia
  `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (sección **REST API**).
- Opción B: en Vercel → **Storage / Marketplace** → **Upstash Redis** → conéctalo al proyecto.
  Las variables `KV_REST_API_URL` / `KV_REST_API_TOKEN` (o `UPSTASH_…`) se detectan automáticamente.

### 3. Despliega en Vercel

1. El repositorio ya está en GitHub (`zp6ahp/telegram-antispam-bot`). En [Vercel](https://vercel.com/new)
   pulsa **Add New… → Project** e importa el repositorio (tu fork si hiciste fork).
2. Framework Preset se detecta como **Next.js**; no hay que cambiar los comandos de build.
3. En **Settings → Environment Variables** basta con añadir las claves de Redis:

   | Variable | Obligatoria | Descripción |
   | --- | --- | --- |
   | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | ✅ | O `KV_REST_API_URL` / `KV_REST_API_TOKEN` de Vercel KV |
   | `FIRST_RUN_PASSWORD` | ⬜ / ✅ production | Código de primer acceso del asistente `/admin`. Obligatorio en producción (si no, el asistente está desactivado); en development/test por defecto es `2468` (o `ALLOW_DEFAULT_FIRST_RUN_CODE=1`) |
   | `SETUP_SECRET` | ⬜ recomendado | Secreto para `/api/setup`, `/api/cron`; también se usa como código de primer acceso si `FIRST_RUN_PASSWORD` no está definido |
   | `CONFIG_ENCRYPTION_KEY` | ⬜ | Clave de cifrado independiente para los secretos en Redis (si no se define, se deriva de `SESSION_SECRET` / del token de Redis REST) |

   Todo lo demás (`BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `ADMIN_IDS`,
   `APP_URL`, `SETUP_SECRET`, contraseña) se configura en el panel. Las variables
   `BOT_TOKEN`, `ADMIN_IDS`, `ADMIN_PASSWORD`, `TELEGRAM_WEBHOOK_SECRET`, `APP_URL`
   siguen siendo compatibles como fallback — ver la tabla más abajo.
4. Pulsa **Deploy**. Cada `git push` posterior a `main` vuelve a desplegar
   automáticamente en Vercel.

### 4. Primer arranque del panel

Abre `https://<tu-dominio>/admin`.

- Si el panel aún no está configurado, aparece el asistente **«Primer arranque»**:
  1. Introduce el **código de primer acceso** — en local por defecto **`2468`** (en producción define
     `FIRST_RUN_PASSWORD`/`SETUP_SECRET`, si no el asistente está desactivado). El código se puede cambiar con la
     variable de entorno `FIRST_RUN_PASSWORD` (o `SETUP_SECRET`/`CRON_SECRET`):
     prioridad `FIRST_RUN_PASSWORD` → `SETUP_SECRET` → `2468`. Si en el entorno está definido
     `FIRST_RUN_PASSWORD`/`SETUP_SECRET`, el valor `2468` no se aplica.
  2. Define la contraseña del administrador (mínimo 8 caracteres), opcionalmente indica tu Telegram ID
     y pega el token del bot. El token se verifica con `getMe`, se guarda
     cifrado y el webhook se configura automáticamente (si la URL de la aplicación es HTTPS).
- Tras la configuración el asistente se cierra para siempre: una nueva llamada a `/api/setup/init`
  devuelve `409`, y dos solicitudes simultáneas no pueden crear ambas el propietario.
- ⚠️ **Importante sobre seguridad:** en producción el código por defecto está desactivado; el `2468` local se describe en la documentación,
  por lo que solo protege de un primer visitante accidental, pero no de quien conozca el
  código. Para una protección real define tu propio `FIRST_RUN_PASSWORD` (o `SETUP_SECRET`) en las
  variables de entorno de Vercel, o termina la configuración justo después del despliegue. La alternativa
  sin asistente es definir de antemano `ADMIN_PASSWORD` + `ADMIN_IDS`.

Si `SETUP_SECRET` / `ADMIN_PASSWORD` / `BOT_TOKEN` ya estaban definidos en env, el asistente puede
no aparecer — inicia sesión con la contraseña de `ADMIN_PASSWORD` o mediante Telegram (`/admin` en el bot,
si `BOT_TOKEN` y `ADMIN_IDS` están definidos). Más tarde se puede cambiar la contraseña en el panel.

### Bases externas de spam y sandbox para nuevos usuarios

Se configuran en la pestaña del chat **«🧪 Nuevos»** («Новички»).

**API key de CAS (Combot Anti-Spam):** entra en [combot.org](https://combot.org) mediante
Telegram → **Settings** → sección **API key** (si no hay clave — **Reset API key**) →
copia la clave → en el panel abre **Bot y acceso** («⚙️ Бот и доступ») → **Secretos** («Секреты») → **CAS API key
(Combot Anti-Spam)** → pega → **Guardar**. La clave se guarda solo cifrada
y no se muestra tras guardarla (igual que el token del bot). Alternativa — la variable
de entorno `CAS_API_KEY`. LOLS (@LolsBot) funciona gratis y sin clave.

Endpoints: `GET https://api.cas.chat/check?user_id=…&api_key=…` (CAS requiere clave;
la respuesta se analiza por `result.offender` / `result.banned` / `result === true`),
`GET https://api.lols.bot/account?id=…&quick=1` (respuesta `banned: true` / `scammer: true`).
Las solicitudes van en paralelo con un tiempo de espera de 1,8 s; el resultado se cachea en Redis
(`spamdb:<user_id>:<providers>`, donde providers son las bases realmente consultadas: `lols`, `cas`,
`lols+cas`; 10 minutos por defecto); si la API falla/no está disponible, la comprobación no bloquea
el mensaje (fail-open), y el error se cachea durante un minuto para no ralentizar el chat.

**Lógica:**
1. **Entrada en el chat** (`chat_member` / `new_chat_members`): antes del captcha y de la bienvenida — comprobación
   en las bases activadas. Encontrado → ban o kick silencioso (configurable), el mensaje de servicio
   de entrada se elimina, el evento se escribe en el registro con el filtro «Base de spam (CAS / LOLS)».
2. **Captcha / entrada**: tras superar el captcha (o de inmediato si el captcha está desactivado) se crea
   el registro de confianza `trust:<chat_id>:<user_id>`: `count = 0`, `trusted = false` (TTL 7 días;
   al alcanzar `trusted = true` — 30 días; con un nuevo `startTrust` se renueva el TTL).
3. **Sandbox** (mientras `trusted = false`): en cada mensaje —
   - nueva comprobación en CAS/LOLS (con la caché — detecta spammers «dormidos»);
   - una vez en el primer mensaje — intento de obtener `bio` con `getChat(user_id)`:
     enlace/`@username` + palabra prohibida de los ajustes del chat → infracción (si Telegram no
     devuelve el bio — se omite la comprobación);
   - **enlaces a otros chats y canales** (`t.me/…`, `telegram.me/…`, `telegram.dog/…`,
     `tg://…`, invitaciones) — interruptor propio, funciona independientemente de la prohibición general de enlaces;
   - enlaces, `@username`, `custom_emoji` — por `entities`/`caption_entities`
     (`url`, `text_link`, `mention`, `custom_emoji`) y por el texto/descripción;
   - reenvíos (`forward_origin`), mensajes más largos que `maxMessageLength`, fotos, documentos,
     vídeos, animaciones/GIF, stickers, audio, notas de voz, vídeos circulares, contactos, ubicación,
     lugares, encuestas;
   - infracción → acción de los ajustes del sandbox (por defecto «eliminar mensaje»),
     el contador no crece; mensaje limpio → `count += 1`, al alcanzar
     `messagesToTrust` → `trusted = true`, y después solo actúan los filtros normales.
4. **Todos los usuarios**: los filtros normales (enlaces, palabras prohibidas, MAYÚSCULAS, emojis, flood,
   duplicados) siguen funcionando también para los usuarios de confianza; los mensajes enviados como canales ajenos
   se eliminan bloqueando el canal; los mensajes editados (`edited_message`)
   se comprueban igual que los nuevos.
5. El sandbox solo afecta a los nuevos miembros que entraron después de activarlo —
   los antiguos sin registro de confianza se consideran de confianza.

### 5. Ajustes del bot en el panel («Bot y acceso»)

La pestaña está disponible para los administradores globales (`ADMIN_IDS`, acceso por contraseña o mediante Telegram).
En ella se puede, sin tocar código ni env:

- **Token del bot** — campo tipo `password`. Tras guardar, el campo siempre está vacío; la API devuelve
  solo el indicador «token definido», el origen (panel / variables de entorno), `@username` y el ID del bot.
  Campo vacío al guardar = «no cambiar». El nuevo token se verifica con `getMe`.
- **Secreto del webhook de Telegram** — se genera automáticamente en el primer arranque o con el botón
  «Generar». Se usa como `secret_token` del webhook y se verifica en cada solicitud
  de Telegram. Tras guardar, el secreto queda oculto.
- **Secreto de configuración y cron (`SETUP_SECRET`)** — se pasa solo en cabeceras: la principal para cron-job.org es `X-Cron-Secret` con el secreto como valor (sin `Bearer`); también se aceptan `X-Setup-Secret` y `Authorization: Bearer <secreto>`. Las cabeceras funcionan para `/api/setup`, `/api/cron` y `/api/cron/ads` (los endpoints cron aceptan solo POST). Si no está definido, se usa el secreto del webhook. Las pistas de ambos secretos y el bloque **«⏰ Cron»** con la URL lista están en
  «Básicos → Bot y acceso» («Основные → Бот и доступ»).
- **URL pública (`APP_URL`)** — por defecto se toma el dominio de Vercel; se puede indicar un dominio
  HTTPS propio. Se usa para el webhook y para los enlaces en los mensajes.
- **IDs de administradores (`ADMIN_IDS`)** — IDs numéricos de Telegram; la lista del panel sustituye a la
  variable de entorno. Tu ID se puede obtener con el comando `/id` en el bot.
- **Nueva contraseña** — mínimo 8 caracteres; se guarda como hash scrypt. Tras cambiar la contraseña, todas
  las demás sesiones se cierran y la actual se conserva.
- **Webhook** — estado (conectado / no configurado / último error de entrega, cola
  de actualizaciones) y botón «Aplicar webhook». Al guardar ajustes con token y URL HTTPS,
  el webhook se aplica automáticamente. Si se cambió manualmente el secreto del webhook o el dominio — pulsa
  «Aplicar webhook» (o guarda los ajustes de nuevo).

Todos los cambios se guardan con el botón común «Guardar» de la cabecera.

### 6. Añade el bot al grupo

1. Añade el bot al grupo y dale **derechos de administrador**:
   - **Eliminar mensajes** — eliminación de spam y mensajes con `/purge`;
   - **Banear usuarios** — ban, kick, captcha;
   - **Restringir miembros** — mute y captcha (obligatorio para el captcha);
   - **Fijar mensajes** — comandos `/pin`, `/unpin`.
2. El bot enviará una bienvenida y aparecerá en la lista de chats del panel.

### 7. Acceso al panel de administración

- **Propietario del bot** (`ADMIN_IDS`): escribe al bot en privado `/admin` → botón
  «🛡️ Abrir panel» (Telegram Mini App, acceso automático). Para entrar en un navegador normal
  usa la contraseña definida en el primer arranque / en el panel.
- **Administrador del chat**: en el grupo envía `/settings` → el botón «Abrir panel de ajustes»
  abre un chat privado con el bot → `/admin` → botón del panel. Este administrador ve y puede
  cambiar solo los chats donde es admin; la pestaña «Bot y acceso» y los ajustes del sistema no están
  disponibles para él. No hay acceso por navegador para él — solo mediante Telegram.

## Comandos del bot

| Comando | Quién puede | Qué hace |
| --- | --- | --- |
| `/start`, `/help` | todos | ayuda, tu ID |
| `/rules` | todos | mostrar las reglas del chat y el enlace a la página de reglas |
| `/report [motivo]` | todos | denuncia respondiendo a un mensaje (no más de una vez cada 30 s) |
| `/warns [objetivo]` | todos | lista de advertencias del usuario (respondiendo o por ID) |
| `/id` | todos | ID del chat, tu ID, ID del autor del mensaje respondido |
| `/admin` | propietario / admin del chat | botón de acceso al panel web (en privado con el bot) |
| `/settings`, `/panel` | admin del chat | enlace para abrir el panel en privado con el bot |
| `/warn [motivo]` | admin del chat | emitir una advertencia (respondiendo o `ID motivo`) |
| `/unwarn`, `/resetwarns` | admin del chat | quitar la última / todas las advertencias |
| `/ban [motivo]`, `/kick [motivo]`, `/unban` | admin del chat | ban / expulsión / desbaneo |
| `/mute [duración] [objetivo]`, `/unmute` | admin del chat | mute (`10m`, `2h`, `1d`, `1w`) y quitar restricciones |
| `/purge` | admin del chat | respondiendo a un mensaje: eliminar todo desde él hasta el comando (hasta 100) |
| `/del` | admin del chat | eliminar el mensaje respondido |
| `/pin`, `/unpin` | admin del chat | fijar / desfijar un mensaje |
| `/setrules <texto>` | admin del chat | definir las reglas del chat (también en el panel) |

El objetivo puede ser el mensaje respondido, un `text_mention` (selección del usuario en las sugerencias
de Telegram) o un ID numérico. Telegram no entrega `@username` a secas a los bots en
grupos, por lo que es más fiable responder a un mensaje o indicar el ID.

## Cómo funciona la moderación

1. El bot recibe la actualización por el webhook `POST /api/webhook` (la cabecera
   `X-Telegram-Bot-Api-Secret-Token` se compara con el secreto del webhook en tiempo constante).
2. Antes de procesar se eliminan los captchas caducados del chat (limpieza perezosa).
3. Los comandos se procesan por separado; los mensajes normales pasan por los filtros:
   reenvíos de canales → enlaces → palabras prohibidas → MAYÚSCULAS → emojis → antiflood → duplicados.
   Actúa la primera regla que coincide.
4. Los administradores del chat (si está activado «No tocar a los administradores»), los admins globales
   y los usuarios de la lista de confianza no se comprueban.
5. Infracción: el mensaje se elimina (si está activado «Eliminar mensajes con infracciones»),
   se aplica la acción del filtro, se escriben estadísticas, registro y mensaje al canal de registros.
6. Las advertencias se guardan con marcas de tiempo: al alcanzar el límite se aplica
   el castigo de la sección «Advertencias», el contador se reinicia. Las advertencias caducadas
   no cuentan.
7. Captcha: el nuevo miembro se restringe durante `timeoutSec` (mínimo 35 s) y recibe
   un mensaje con botón. Tras la pulsación correcta se levantan las restricciones y el mensaje
   del captcha se elimina. Si no lo supera a tiempo — se aplica `failAction`.
   Los captchas caducados también se pueden limpiar con una solicitud cron externa `POST /api/cron`.

Limitaciones de Telegram: el bot puede eliminar mensajes de no más de 48 horas; captcha y mute
requieren el derecho de administrador «Restringir miembros»; el captcha no se aplica a bots
ni a administradores del chat. Al convertir un grupo en supergrupo, los ajustes, estadísticas y registro
se trasladan automáticamente al nuevo ID y el registro antiguo se elimina. En la lista de chats y en la cabecera, el ID del chat
se muestra enmarcado en verde cuando el bot está en el chat y en rojo cuando no lo está; la cabecera muestra siempre
el nombre del chat y solo el ID enmarcado, mientras que el username del bot aparece en la descripción del chat en la lista.
Si en la lista de chats queda un registro inactivo con el ID enmarcado en rojo (por ejemplo, de un ID antiguo), se puede
eliminar con el botón «Eliminar de la lista» en la cabecera (para admins globales).

## Secciones del panel

En el menú principal hay tres botones de sección: **⚙️ Básicos** («Основные»), **🛡️ Antispam** («Антиспам»),
**📣 Publicidad** («Реклама») (esta última — solo para admins globales). El botón **📊 Resumen** («Обзор») está en la esquina superior derecha,
en la fila con el nombre del chat. La sección y subsección activas están resaltadas; las subsecciones
se abren como segunda fila de botones; ambos menús usan una cuadrícula común de 3 columnas con el mismo tamaño de botones en escritorio y móvil.

- **📊 Resumen** — contadores (mensajes, infracciones, advertencias, castigos, captcha),
  gráfico de 7 días, interruptores principales, selector de **idioma del chat**, canal de registros y usuarios de confianza.
- **⚙️ Básicos**:
  - **Bot y acceso** (admins globales) — token del bot, secretos del webhook/configuración,
    CAS API key, `APP_URL`, `ADMIN_IDS`, cambio de contraseña, estado del webhook;
  - **Reglas y bienvenida** — texto de reglas del chat y bienvenida para nuevos miembros;
  - **Registro** — últimos 100 eventos.
- **🛡️ Antispam**:
  - **STOP** — enlaces, palabras prohibidas, MAYÚSCULAS, emojis, reenvíos de canales y mensajes
    enviados como canales, flood y duplicados; **Nuevos** — captcha, bases externas CAS/LOLS y
    sandbox; **Advertencias**.
- **📣 Publicidad** (admins globales) — **Publicaciones y programación**: publicaciones publicitarias/anuncios
  enviados como el bot, programación, botón, fijar, autoeliminación, «Enviar ahora».
  El bloque **«⏰ Cron»** con la URL para cron-job.org está en «⚙️ Básicos → Bot y acceso».

La cabecera fija muestra siempre el nombre del chat seleccionado y solo su ID en un marco de color:
verde si el bot está en el chat, rojo si no está. La lista de chats de la barra lateral muestra el mismo
marco con el ID y el `@username` del bot al lado. El desplegable compacto de idiomas `EN / ES / RU`
está en la cabecera y en las pantallas de acceso/configuración inicial.

Si hay cambios sin guardar, el botón «Guardar» de la cabecera fija se vuelve azul y se activa;
cuando todo está guardado, es verde y muestra «Guardado ✓». «Guardar» envía al servidor tanto los ajustes
del chat como los del sistema (si cambiaron); «Restablecer» devuelve los últimos valores guardados.
La cabecera permanece en la parte superior de la pantalla en escritorio y en móvil/PWA.

## Guía de uso del panel

Esta sección explica dónde rellenar cada ajuste y cómo usar el panel día a día.

### 1. Acceso y roles

- **Administradores globales** (`ADMIN_IDS` o acceso por contraseña) ven todos los chats, pueden abrir **Básicos → Bot y acceso** («Основные → Бот и доступ»), gestionar la publicidad y eliminar chats de la lista.
  - En Telegram: envía `/admin` al bot en un chat privado → pulsa **Abrir panel** (la Mini App inicia sesión automáticamente).
  - En el navegador: abre `https://<tu-dominio>/admin` e introduce la contraseña del administrador.
- **Administradores del chat**: tras enviar `/settings` en el grupo reciben un botón. Abren el panel solo mediante Telegram y ven únicamente los chats donde son administradores; **Bot y acceso** y los ajustes del sistema no están disponibles para ellos.
- **Salir:** botón **Salir** («Выйти») al final de la barra lateral.
- **Primer acceso:** si el panel aún no está configurado, `/admin` abre el asistente **Primer inicio** («Первый запуск»). Introduce el código de primer acceso (`FIRST_RUN_PASSWORD` o `SETUP_SECRET`; en local dev/test por defecto `2468`), crea una contraseña (mínimo 8 caracteres), opcionalmente indica tu Telegram ID y el token del bot y completa la configuración. El asistente solo se puede completar una vez; una segunda llamada a `/api/setup/init` devuelve `409`.

### 2. Cabecera, lista de chats e idiomas

- La **cabecera permanece fija** arriba en escritorio, móvil y PWA. Siempre muestra el nombre del chat seleccionado (en todas las pestañas, incluida Bot y acceso) y una sola línea con el ID del chat en un marco de color:
  - **verde** — el bot está en el chat;
  - **rojo** — el bot no está en el chat.
  Al pasar el ratón por el marco se ven el ID completo y el estado. Si no hay chat seleccionado, la cabecera muestra el título del panel y una sugerencia para elegir un chat.
- La **lista de chats de la barra lateral** muestra el título del chat, el mismo marco de color con el ID y el `@username` del bot (los nombres largos se recortan con puntos suspensivos). Al pasar el ratón por un chat, la ayuda contextual muestra título, ID, username y estado.
- El **selector de idioma de la interfaz** es un desplegable compacto `EN / ES / RU` en la cabecera y en las pantallas de acceso/primer inicio. Se abre debajo del botón y tiene exactamente su misma anchura. La elección afecta solo a la interfaz del panel, se guarda en el navegador (`localStorage` + cookie) y por defecto es inglés.
- El **idioma del chat** se define por separado en **Resumen → Idioma del chat** («Обзор → Язык чата»): `English`, `Русский`, `Español`. Controla las respuestas del bot, las notificaciones, los mensajes al canal de registros, la página pública `/rules/<chat_id>` y las plantillas predeterminadas de reglas/bienvenida. Los chats nuevos usan inglés por defecto; los existentes conservan el ruso. Las palabras prohibidas son una lista compartida y no cambian con el idioma. Al cambiar el idioma del chat, las plantillas predeterminadas de reglas/bienvenida se traducen automáticamente; las reglas/bienvenida personalizadas se mantienen tal como se escribieron.
- **Navegación:** el menú principal tiene **Básicos** («Основные»), **Antispam** («Антиспам») y **Publicidad** («Реклама»); las subsecciones se abren en la segunda fila. **Resumen** («Обзор») es el botón de la esquina superior derecha. En móvil, el botón **☰** abre la lista de chats.

### 3. «Guardar» y «Restablecer»

Los botones de la cabecera funcionan tanto con los ajustes del chat como con los del sistema:

| Botón | Significado |
| --- | --- |
| Azul **Guardar** (activo) | Hay cambios sin guardar. Pulsa para guardarlos. |
| Azul **Guardando…** (desactivado) | Se está guardando. |
| Verde **Guardado ✓** (desactivado) | No hay cambios sin guardar; los ajustes coinciden con el servidor. |
| **Restablecer** | Devuelve los borradores del chat y del sistema a los últimos valores guardados. Activo solo si hay algo que restablecer; no modifica los datos del servidor. |

- **Guardar** guarda primero los ajustes del sistema modificados (`PUT /api/admin/system`) y después los ajustes del chat modificados (`PUT /api/admin/chats/:id`). Los campos de nueva contraseña se validan antes de enviar. El webhook se vuelve a aplicar automáticamente tras guardar el token del bot o cambios del webhook.
- Si falla el guardado del sistema, el panel cambia a **Bot y acceso** para poder corregir el error.
- **Publicidad → Publicaciones y programación** tiene su propio editor con **Guardar publicación / Crear publicación** y **Cancelar**; el botón Guardar de la cabecera no guarda una publicación que se esté editando.

### 4. Dónde rellenar cada cosa

| Ajuste | Dónde obtenerlo | Dónde introducirlo | Notas |
| --- | --- | --- | --- |
| URL y token de Redis | [Upstash Console](https://console.upstash.com) → Redis → **REST API**, o Vercel **Storage / Marketplace** | Variables de entorno de Vercel (o `.env.local`) | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` o `KV_REST_API_URL` / `KV_REST_API_TOKEN`. En env solo son obligatorias las claves de almacenamiento; sin Redis los datos viven en la memoria del proceso. |
| Código de primer acceso | Variable de entorno | Asistente de primer inicio en `/admin` | En producción define `FIRST_RUN_PASSWORD` (o `SETUP_SECRET` / `CRON_SECRET`); en local dev/test por defecto `2468`. Prioridad: `FIRST_RUN_PASSWORD` → `SETUP_SECRET` → `2468`. |
| Contraseña del administrador | Invéntala tú | Asistente de primer inicio o **Básicos → Bot y acceso → Acceso al panel** («Доступ к панели») | Mínimo 8 caracteres; se guarda como hash scrypt. Al cambiarla se cierran las demás sesiones y se conserva la actual. |
| Token del bot | [@BotFather](https://t.me/BotFather) → `/newbot` | Asistente de primer inicio o **Básicos → Bot y acceso → Bot de Telegram** («Telegram-бот») | Solo escritura: se verifica con `getMe`, se cifra con AES-256-GCM y nunca se devuelve por la API. Deja el campo vacío para conservar el token actual. |
| IDs de administradores globales | [@userinfobot](https://t.me/userinfobot) o `/id` en el bot | Asistente de primer inicio o **Básicos → Bot y acceso → Acceso al panel** | IDs numéricos de Telegram separados por comas o saltos de línea. La lista del panel sustituye a la variable de entorno `ADMIN_IDS`. |
| URL pública de la aplicación | Tu dominio HTTPS o el dominio de Vercel | **Básicos → Bot y acceso → Webhook y URL de la aplicación** («Вебхук и адрес приложения») | Déjalo vacío para usar automáticamente el dominio de Vercel. Los webhooks de Telegram requieren `https://`. Se usa para el webhook y los enlaces en mensajes/reglas. |
| Secreto del webhook de Telegram | Se genera automáticamente o con **Generar** | **Básicos → Bot y acceso → Secretos** («Секреты») | 8–256 caracteres: letras latinas, dígitos, `_`, `-`. Obligatorio para `/api/webhook`. Tras cambiarlo, pulsa Guardar (el webhook se vuelve a aplicar). Después de guardar queda oculto. |
| Secreto de configuración y cron (`SETUP_SECRET`) | Genéralo o define el tuyo | **Básicos → Bot y acceso → Secretos** | Se usa para `/api/setup`, `/api/cron`, `/api/cron/ads` mediante la cabecera `X-Cron-Secret` con el secreto como valor (método principal); también se aceptan `X-Setup-Secret` y `Authorization: Bearer …`. Si está vacío, se usa el secreto del webhook. |
| CAS API key (Combot Anti-Spam) | [combot.org](https://combot.org) mediante Telegram → **Settings → API key** | **Básicos → Bot y acceso → Secretos → CAS API key** | Opcional; solo se necesita para la comprobación CAS. LOLS funciona sin clave. Se guarda cifrada y es de solo escritura. |
| Canal de registros | ID del canal de Telegram (`-100…`) o `@channel_username` | **Resumen → Registros y usuarios de confianza → ID del canal de registros** («Логи и доверенные пользователи») | El bot debe ser administrador del canal. Allí llegan todos los castigos, denuncias y eventos de captcha. |
| Usuarios de confianza | IDs de Telegram | **Resumen → Registros y usuarios de confianza → Usuarios de confianza** | IDs separados por comas o saltos de línea; estos usuarios nunca se moderan. |
| Idioma del chat | Elige de la lista | **Resumen → Idioma del chat** | `EN` / `RU` / `ES` (English, Русский, Español). Afecta a los mensajes del bot, la página pública de reglas y las plantillas predeterminadas; las palabras prohibidas son comunes. |
| Filtros y límites | Tu política de moderación | **Antispam → STOP** («СТОП») | Enlaces/dominios, palabras prohibidas (normales o regex), MAYÚSCULAS, emojis, reenvíos de canales/mensajes como canales, flood, duplicados: activar/desactivar, umbral, acción (eliminar/avisar/silenciar/expulsar/banear), duración del silencio. |
| Comprobaciones de nuevos usuarios | Tu política de moderación | **Antispam → Nuevos** («Новички») | Modo/tiempo/acción del captcha, comprobaciones CAS/LOLS y caché, reglas del sandbox (mensajes para confianza, longitud máxima, enlaces de Telegram, menciones, medios, bio, reenvíos). |
| Limpieza de mensajes del bot | Tus preferencias de limpieza del chat | **Antispam → Nuevos → Limpieza de mensajes del bot** | Borrado automático de mensajes del bot en grupos tras N minutos (1–10080). Ámbito: solo al entrar (bienvenida) o todos los mensajes de servicio del bot (avisos, notificaciones de castigo, respuestas a comandos). Se ejecuta en la siguiente actualización o por cron; captcha y publicaciones tienen su propio borrado; chats privados y canal de registros no se tocan. |
| Reglas y bienvenida | Escribe las tuyas o usa las predeterminadas | **Básicos → Reglas y bienvenida** («Правила и приветствие») | Las reglas se muestran con `/rules` y en `/rules/<chat_id>`. La bienvenida admite `{name}`, `{chat}`, `{rules_url}`, `{rules}` y HTML de Telegram. Las plantillas predeterminadas siguen el idioma del chat. |
| Advertencias | Tu política de moderación | **Antispam → Advertencias** («Предупреждения») | Máximo de advertencias, castigo al alcanzar el límite, duración del silencio, días de vigencia. |
| Publicaciones publicitarias | Tu contenido publicitario | **Publicidad → Publicaciones y programación** («Посты и расписание») | Crea una publicación, elige programación (una vez/diaria/por días/cada N horas), zona horaria, botón, fijar, autoeliminación; guarda dentro del editor. |
| Cron de publicidad | Cópialo del panel | **Básicos → Bot y acceso → Cron** → pégalo en [cron-job.org](https://cron-job.org) | URL `https://<dominio>/api/cron/ads` (sin `?secret=`); método POST, intervalo 1 minuto, en Advanced → Headers la cabecera `X-Cron-Secret` = el secreto de `SETUP_SECRET`. La guía paso a paso y los botones de copiar están en la tarjeta «⏰ Cron». Obligatorio para publicaciones programadas y autoeliminación. |
| Permisos del bot en Telegram | Ajustes de administradores del grupo | Grupo → Administradores → permisos del bot | Activa **Eliminar mensajes**, **Banear usuarios**, **Restringir miembros** (captcha/silencio), **Fijar mensajes** (opcional para `/pin`). También desactiva el modo privacidad en @BotFather o haz al bot administrador. |

### 5. Lista de comprobación de la primera configuración

1. Despliega el proyecto de GitHub en Vercel y añade las variables de Redis y `FIRST_RUN_PASSWORD` (o `SETUP_SECRET`).
2. Abre `https://<dominio>/admin` y completa el asistente **Primer inicio** (código, contraseña, ID de administrador, token del bot opcional).
3. En **Básicos → Bot y acceso**, comprueba que el token esté definido, el webhook conectado y `APP_URL` sea HTTPS; añade la CAS API key si hace falta.
4. Añade el bot al grupo y concédeles derechos de administrador; el chat aparecerá en la barra lateral.
5. Selecciona el chat y establece el **idioma del chat** en **Resumen**.
6. Configura **Antispam → STOP**, **Nuevos** y **Advertencias**; pulsa el botón azul **Guardar** y espera al verde **Guardado ✓**.
7. Configura **Reglas y bienvenida** y guarda. Comprueba `/rules` en el grupo y abre la página pública de reglas.
8. Prueba el bot desde una cuenta que no sea administrador: envía un enlace/palabra prohibida, comprueba el captcha, ejecuta `/id`, `/warns`, `/report`; revisa **Resumen** y **Registro**.
9. Opcional: en **Publicidad** crea una publicación, prueba **Enviar ahora**, configura la programación y añade la URL del cron en cron-job.org; revisa el heartbeat en la tarjeta **Cron**.
10. Opcional: instala el panel como PWA en el móvil y comprueba la cabecera fija y el botón Guardar.

### 6. Uso diario

- Abre **Resumen** para ver los contadores y el gráfico de 7 días; **Registro** muestra los últimos 100 eventos.
- Cambia ajustes, espera a que el botón Guardar se vuelva azul y pulsa **Guardar**; el verde **Guardado ✓** confirma que el servidor aceptó los cambios. **Restablecer** descarta solo los cambios locales.
- En **Básicos → Bot y acceso**, revisa el estado del webhook y el heartbeat de **Cron**; aplica el webhook manualmente si cambiaste el secreto o el dominio.
- En **Publicidad**, pausa/reanuda publicaciones, edita una publicación para corregir errores y usa **Enviar ahora** para una prueba inmediata; si un envío manual queda atascado, usa **Restablecer envío atascado**.
- Usa los comandos de Telegram (`/warn`, `/ban`, `/mute`, `/purge`, `/report`, etc.) para moderar rápidamente; todas las acciones aparecen en el registro.
- Cierra la sesión con **Salir** si usas el panel en un dispositivo compartido.

## Publicaciones publicitarias programadas

La sección **«📣 Publicidad» → «Publicaciones y programación»** está disponible solo para administradores globales
(`ADMIN_IDS` / acceso por contraseña). Las publicaciones están asociadas al chat seleccionado en la barra lateral.

Qué admite una publicación: título para el panel, texto en HTML (`<b>`, `<i>`, `<a href=…>`, `<code>`,
`<blockquote>`), foto opcional por enlace directo (entonces el texto es una descripción de hasta 1024
caracteres), botón de enlace, fijar el mensaje, envío silencioso, autoeliminación a los
N minutos (0 — no eliminar). Programación: **una vez** (fecha y hora), **diaria** (hora),
**por días de la semana** (Lun–Dom + hora), **cada N horas** (1–168). La zona horaria se toma del
navegador (IANA, por ejemplo `Europe/Moscow`) y se guarda en la programación; «Próximo envío»
se muestra en la hora local del navegador. Están disponibles pausar/reanudar, editar,
eliminar, «Enviar ahora» y un contador de envíos; los errores de Telegram se muestran en la tarjeta de la publicación.

**Ejecución automática (obligatoria para la programación).** Vercel no mantiene temporizadores en segundo plano, por lo que
un cron externo llama cada minuto a un endpoint protegido. La URL lista con botones de copiar
y las instrucciones paso a paso están en el panel: **«⚙️ Básicos → Bot y acceso → ⏰ Cron»**:

```
POST https://<tu-dominio>/api/cron/ads
X-Cron-Secret: <SECRETO>
```

`SECRETO` — «Secreto de configuración y cron» de **«Básicos → Bot y acceso → Secretos»**
(si no está definido — se usa el secreto del webhook). `X-Cron-Secret` es el método principal y más simple:
el valor de la cabecera es el propio secreto, sin el prefijo `Bearer`. También se admiten las cabeceras
`Authorization: Bearer <SECRETO>` y `X-Setup-Secret`.

Configuración en [cron-job.org](https://cron-job.org):
1. **Create cronjob** → pestaña **Common**: URL `https://<tu-dominio>/api/cron/ads` (sin `?secret=`), Schedule → **Every 1 minute**.
2. Pestaña/sección **Advanced**: Request method → **POST**.
3. Ahí, en **Advanced → Headers → Add header**: Name = `X-Cron-Secret`, Value = `<SECRETO>` (sin `Bearer`, comillas ni espacios).
4. **Save** y luego **Test run**: debe devolver HTTP 200 y un JSON como `{"ok":true,...}`.
5. Al cabo de un minuto pulsa Actualizar en la tarjeta **Cron** — aparecerá el latido. Si Test run devuelve 403, comprueba el nombre/valor de la cabecera; si devuelve 405, no está seleccionado POST.
El endpoint devuelve JSON `{"ok":true,"sent":N,"failed":M,"skipped":S,"recovered":R,"deleted":K,"chats":C}`
(si el bloqueo ya está ocupado por otra ejecución — `{"ok":true,"locked":true,...}` con contadores a cero).
Las ejecuciones simultáneas están protegidas por un bloqueo en Redis; las autoeliminaciones se procesan ahí mismo.
Sin cron las publicaciones programadas no se envían, pero el botón «Enviar ahora» funciona siempre.

## Instalación en el móvil (PWA)

El panel es una aplicación web completa (PWA): `manifest.webmanifest`, service worker
(`/sw.js`), iconos 192/512/maskable y apple-touch-icon, `viewport-fit=cover` y márgenes
seguros para el notch. El service worker no cachea las respuestas de la API — solo el shell y los estáticos.

- **Android / Chrome / Edge:** abre `https://<dominio>/admin` → menú del navegador ⋮ →
  **«Instalar aplicación»** (o pulsa el botón flotante **«📲 Instalar aplicación»**,
  que aparece cuando el navegador ofrece la instalación). En la pantalla de inicio aparecerá el
  icono «AntiSpam Bot»; la aplicación se abrirá a pantalla completa sin barra de direcciones.
- **iPhone / iPad (Safari):** abre `https://<dominio>/admin` → botón **«Compartir»** →
  **«Añadir a pantalla de inicio»** → **«Añadir»**. Inicio desde el icono de la pantalla de inicio.
- **Telegram:** la misma funcionalidad ya está disponible como Mini App — `/admin` en el chat privado con el bot
  → botón «Abrir panel». Acceso automático, sin contraseña.
- El acceso en la aplicación instalada usa la misma contraseña (la sesión se guarda en cookie 7 días).
  Las actualizaciones se descargan automáticamente al volver a abrir (network-first para páginas).

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | ✅ | Upstash Redis REST — almacenamiento de configuración y datos |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | ✅ (alternativa) | Variables de la integración de Vercel KV |
| `CONFIG_ENCRYPTION_KEY` | ⬜ | Clave de cifrado de secretos (AES-256-GCM). Si no se define — se deriva de `SESSION_SECRET`, luego del token de Redis REST |
| `FIRST_RUN_PASSWORD` | ⬜ / ✅ production | Código de primer acceso del asistente `/admin` (tiene prioridad sobre `SETUP_SECRET`). Obligatorio en producción; en development/test por defecto `2468` |
| `FIRST_RUN_PIN` | ⬜ | Sinónimo de `FIRST_RUN_PASSWORD` (compatibilidad) |
| `SETUP_SECRET` | ⬜ recomendado | Secreto para `/api/setup` y `/api/cron`, y código de primer acceso si `FIRST_RUN_PASSWORD` no está definido |
| `ALLOW_DEFAULT_FIRST_RUN_CODE` | ⬜ solo dev/test | `1` permite el código de primer acceso `2468` fuera de development/test (no recomendado en producción) |
| `SESSION_REVOKE_CACHE_TTL_MS` | ⬜ | TTL de la caché negativa de sesiones activas en ms. Por defecto `1000` (la revocación desde otra instancia se aplica en ≤1 s); `0` — comprobar Redis en cada solicitud. Las operaciones sensibles (`PUT /api/admin/system`, `POST /api/admin/system/webhook`) siempre usan `fresh: true` saltándose la caché |
| `SESSION_REVOKE_FAIL_CLOSED` | ⬜ | `1` — si Redis no está disponible, considerar la sesión inválida (fail-closed); `0` — permitir fail-open. Si no se define: fail-closed en producción, fail-open en local. Ejemplo: `SESSION_REVOKE_FAIL_CLOSED=1` |
| `CAPTCHA_CLEANUP_DISTRIBUTED` | ⬜ | `1` — publicar la invalidación de la limpieza perezosa de captchas en Redis (`captcha:cleanup:invalidate:<chatId>`, TTL 60 s) y contadores diarios `captcha:cleanup:metrics:<YYYY-MM-DD>:published|consumed` (TTL 7 días), para que otras instancias comprueben el mapa de inmediato; por defecto caché local de 15 s |
| `RATE_LIMIT_FAIL_CLOSED` | ⬜ | `1` — bloquear siempre login/setup si Redis no está disponible; `0` — usar siempre el fallback en memoria local. Si no se define: fail-closed activado en producción (`NODE_ENV=production` o `VERCEL_ENV=production`), en local fallback en memoria. Ejemplo para producción: `RATE_LIMIT_FAIL_CLOSED=1`; para depurar en staging: `RATE_LIMIT_FAIL_CLOSED=0` |
| `ALLOW_REDIS_CAS_FALLBACK` | ⬜ | `1` — permitir el fallback CAS no atómico (GET+DEL/EXPIRE) si no hay Lua EVAL. Por defecto prohibido: CAS/bloqueos lanzan `REDIS_LUA_UNSUPPORTED`. Comprobación: `npm run check:redis-cas`; si Lua no es compatible, activa `ALLOW_REDIS_CAS_FALLBACK=1` como medida temporal o cambia a un Redis con Lua |
| `BOT_TOKEN` | ⬜ fallback | Token del bot; tiene prioridad el valor guardado en el panel |
| `TELEGRAM_BOT_TOKEN` | ⬜ fallback | Sinónimo de `BOT_TOKEN` |
| `TELEGRAM_WEBHOOK_SECRET` | ⬜ fallback | Secreto del webhook; en la configuración inicial se reutiliza y se guarda en el panel |
| `ADMIN_IDS` | ⬜ fallback | IDs de administradores globales; la lista del panel sustituye a la variable |
| `ADMIN_ID` | ⬜ fallback | Sinónimo de `ADMIN_IDS` (uno o varios IDs) |
| `ADMIN_PASSWORD` | ⬜ fallback | Contraseña de acceso al panel en navegador (actúa mientras no haya contraseña en el panel) |
| `CAS_API_KEY` | ⬜ fallback | API key de CAS (Combot Anti-Spam); tiene prioridad la del panel «Bot y acceso» → «CAS API key» |
| `APP_URL` | ⬜ fallback | URL pública; si no, se usa `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` |
| `NEXT_PUBLIC_APP_URL` | ⬜ fallback | Sinónimo de `APP_URL` |
| `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` | ⬜ auto | Vercel las determina automáticamente para la URL pública |
| `VERCEL_ENV` / `NODE_ENV` | ⬜ auto | Determinan el modo producción (incluido fail-closed rate-limit por defecto y cookie `Secure`) |
| `SESSION_SECRET` | ⬜ | Puede usarse como material de clave (cifrado de secretos y firma de sesiones) |
| `CRON_SECRET` | ⬜ | Sinónimo de `SETUP_SECRET` (compatible con Vercel Cron) |
| `CRON_LEGACY_QUERY` | ⬜ | `0` — desactiva la autenticación legacy temporal de cron mediante `GET ?secret=` (tras pasar cron-job.org a `POST` + cabecera `X-Cron-Secret`) |
| `OBSERVABILITY_WEBHOOK_URL` / `OBSERVABILITY_TOKEN` | ⬜ | Destino JSON externo para métricas y alertas (picos de errores de webhook, cron obsoleto/fallido) y su token Bearer; Vercel Log Drains también ingiere los logs JSON |
| `ALERT_WEBHOOK_ERRORS` / `ALERT_WEBHOOK_WINDOW_MS` | ⬜ | Umbral de alerta por errores de webhook (por defecto 10 errores por 60000 ms) |
| `HEALTH_CRON_STALE_MS` / `ALERT_CRON_COOLDOWN_MS` | ⬜ | Umbral de cron obsoleto para `/api/health` (150000 ms) y cooldown de alerta (300000 ms) |

**Prioridad de valores:** panel (Redis) → variables de entorno → autodetección de Vercel.
Los secretos de las variables de entorno nunca se devuelven en la API; en el panel se muestra
solo el origen («guardado en el panel» / «de variables de entorno» / «no definido»).

## HTTP API

| Método y ruta | Propósito |
| --- | --- |
| `POST /api/webhook` | Recepción de actualizaciones de Telegram (solo con el secret token correcto) |
| `GET/POST/DELETE /api/setup` | Instalar / restablecer cola / eliminar webhook y comandos (cabecera `X-Cron-Secret` o `X-Setup-Secret` / `Authorization: Bearer <SETUP_SECRET>`) |
| `POST /api/cron` | Procesar captchas caducados en todos los chats (opcional; cabecera `X-Cron-Secret` = `SETUP_SECRET`) |
| `POST /api/cron/ads` | Enviar publicaciones programadas y ejecutar autoeliminaciones (cron-job.org cada minuto; cabecera `X-Cron-Secret` = `SETUP_SECRET`) |
| `GET /api/health` | Health-check público de monitorización: `503` si el heartbeat de cron está obsoleto o la última ejecución falló |
| `GET /api/admin/ads?chatId=…` | Lista de publicaciones del chat (solo admins globales) |
| `POST/PUT/DELETE /api/admin/ads` | Crear / modificar / eliminar una publicación |
| `POST /api/admin/ads/send` | «Enviar ahora» la publicación seleccionada |
| `POST /api/setup/init` | Configuración inicial del panel (una vez, `SET NX`, rate-limit) |
| `POST /api/auth/telegram` | Acceso con `initData` de Telegram Mini App, coloca la cookie de sesión |
| `POST /api/auth/login` | Acceso por contraseña (rate-limit 10 intentos / 10 min por IP) |
| `POST /api/auth/logout` | Salir |
| `GET /api/auth/me` | Usuario actual, chats disponibles, indicador de configuración inicial |
| `GET /api/admin/chats` | Lista de chats disponibles |
| `GET /api/admin/chats/:id` | Ajustes, estadísticas y registro del chat |
| `PUT /api/admin/chats/:id` | Guardar ajustes del chat (`{ "settings": { … } }`) |
| `DELETE /api/admin/chats/:id` | Eliminar un registro de chat de la lista (solo admins globales) |
| `GET /api/admin/system` | Metadatos del sistema y estado del webhook (sin secretos) |
| `GET /api/admin/system/cron` | Estado de la última ejecución del cron de publicidad (solo admins globales) |
| `PUT /api/admin/system` | Guardar token/secretos/`APP_URL`/`ADMIN_IDS`/contraseña; los secretos no se devuelven |
| `POST /api/admin/system/webhook` | Aplicar el webhook con el token y el secreto guardados |

## Desarrollo local

```bash
npm install
cp .env.example .env.local     # como mínimo rellena Redis (o déjalo vacío — se usará memoria)
npm run dev                    # http://localhost:3000/admin — asistente de primer arranque (código 2468)
```

Sin Redis los ajustes (incluido el token) viven en la memoria del proceso y se reinician al reiniciar —
para una prueba completa es mejor un Upstash gratuito. Para que Telegram envíe actualizaciones
a la máquina local se necesita un túnel HTTPS público (por ejemplo,
`cloudflared tunnel --url http://localhost:3000`): indícalo en el campo «URL pública»
del panel y pulsa «Aplicar webhook». Alternativa — `npm run setup` con `.env.local`
(`BOT_TOKEN`, `APP_URL`, `TELEGRAM_WEBHOOK_SECRET`; el secreto del webhook es obligatorio — sin él
el script termina con error y `/api/webhook` rechaza las solicitudes). El script toma los ajustes
del panel (Redis) si están guardados allí; si no, de las variables de entorno.

Recuperación tras un fallo del rollback de migración: si en el marcador `chat:migration:<oldId>` quedó `rollbackIncomplete: true`, la instantánea se guarda en `chat:migration-snapshot:<oldId>`; el rollback seguro repetido se lanza con `npm run recover-migration -- <oldChatId>` (o `recoverIncompleteMigration(oldChatId)` de `lib/chatdata.js`).

Comprobación de Redis CAS (Lua EVAL): `npm run check:redis-cas` — verifica `EVAL`, compare-and-del y compare-and-expire en una clave temporal; si no hay soporte de Lua, sugiere `ALLOW_REDIS_CAS_FALLBACK=1`. Para production/staging ejecútala con `UPSTASH_REDIS_REST_URL`/`TOKEN` reales. Detalles y estado — en [`docs/redis-cas-check.es.md`](docs/redis-cas-check.es.md) (la comprobación real en Upstash se superó el 2026-12-23: Lua EVAL y CAS funcionan); en CI hay un paso y un workflow separado `Redis CAS check` (se ejecutan cuando están definidos los secrets `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`).

Ejemplos de configuración de límites y sesiones:
```bash
# production: bloquear login/setup si Redis no está disponible (ya activado por defecto)
RATE_LIMIT_FAIL_CLOSED=1
# staging: permitir fallback en memoria local para depuración
RATE_LIMIT_FAIL_CLOSED=0
# comprobar la revocación de sesión en Redis en cada solicitud (sin caché de 1 segundo)
SESSION_REVOKE_CACHE_TTL_MS=0
# permitir temporalmente CAS no atómico si Redis no soporta Lua
ALLOW_REDIS_CAS_FALLBACK=1
```

Contrato de errores de la API: [`docs/api-errors.es.md`](docs/api-errors.es.md) — formato de respuesta `{ ok: false, code, error }`, reglas de localización, respuestas de servicio no localizables y catálogo completo en `lib/error-codes.ts`. CI lo comprueba con `npm run check:contracts` tras el build.

Comprobación de build: `npm run build`.
Comprobación de código y pruebas: `npm run lint` (check-scope para tests/scripts + Biome `noExplicitAny` para TypeScript), `npm run typecheck`, `npm test`, `npm run test:coverage`, `npm run test:coverage:components`, `npm run test:e2e` (incluidos CSP y axe a11y), `npm run bench:webhook` (los autotests están en `tests/` y se ejecutan
con `node --test` integrado + JSX-loader; informe general — umbrales 80/90/80, componentes — 80/90/80; CI — `.github/workflows/ci.yml`).
E2E smoke: `npm run test:e2e` (Playwright, proyectos escritorio + Pixel 7 móvil Chromium + iPhone 13 WebKit; requiere `npm run build` previo; en local instala navegadores con `npx playwright install chromium webkit` y para proyectos Chromium puedes usar `PLAYWRIGHT_CHANNEL=chrome`; en CI Chromium y WebKit se instalan automáticamente, su caché depende de `package-lock.json` y los fallos suben `playwright-report/` y `test-results/`). Comprobación de contratos/bundle: `npm run check:contracts` (después del build). Docs de errores: `npm run docs:errors` / `npm run docs:errors:check` (también en CI).

## Diagnóstico de publicidad y captchas

- **Marcadores de publicidad atascados:**
  ```bash
  npm run ads:inflight                       # lista de todos los inFlight/manualInFlight
  npm run ads:inflight -- <chatId>           # solo para un chat
  npm run ads:inflight -- --clear <chatId> <adId>  # restablecer marcadores y claves de resultado
  ```
  Ejemplo de salida del reset:
  ```text
  $ npm run ads:inflight -- --clear -1001234567890 3f2a1b4c-...
  ✅ Маркеры поста 3f2a1b4c-... в чате -1001234567890 сброшены (были: да).
  ```
  Los `inFlight` obsoletos sin resultado con más de 30 minutos se restablecen y reintentan automáticamente en `processDueAds`; los marcadores recientes desconocidos siguen omitiéndose para no enviar duplicados. Los `manualInFlight` manuales se restauran en segundo plano según el resultado o se limpian por TTL de 10 minutos. Si `skipped >= 3` seguidos, el heartbeat y `CronCard` muestran una alerta.
- **Limpieza perezosa de captchas:** por defecto se usa una caché local de 15 s. Con `CAPTCHA_CLEANUP_DISTRIBUTED=1`, cambiar el mapa de captchas publica una clave de invalidación en Redis (`captcha:cleanup:invalidate:<chatId>`, TTL 60 s), y otras instancias comprueban el mapa de inmediato:
  ```bash
  CAPTCHA_CLEANUP_DISTRIBUTED=1 npm run dev
  # o en .env.local / variables de entorno de Vercel
  ```
  Los contadores `published/consumed` están en `lib/captcha/metrics.js`: en local disponibles mediante `getCaptchaCleanupMetrics()`, en modo distribuido mediante `readCaptchaCleanupMetrics()`; en Redis rotan por día (`captcha:cleanup:metrics:<YYYY-MM-DD>:*`) con TTL de 7 días. Al consumir una invalidación se escribe una advertencia en el registro con el número total de activaciones.

## Seguridad

- **Token del bot — write-only.** Solo se acepta en `PUT /api/admin/system` (y en el
  asistente de primer arranque), se verifica con `getMe`, se cifra con AES-256-GCM y se guarda
  en Redis solo como criptograma. Ni `GET /api/admin/system`, ni `PUT`, ni
  `/api/auth/me`, ni los errores/registros contienen su valor. Tras guardar, el campo de entrada se
  limpia; las respuestas solo tienen `botTokenSet`, el origen, `@username` y el ID del bot.
- **Cifrado de secretos.** El token, los secretos del webhook/configuración y el hash scrypt de la contraseña están en
  un bloque cifrado (AAD, IV aleatorio). La clave se deriva mediante HKDF de
  `CONFIG_ENCRYPTION_KEY` → `SESSION_SECRET` → token de Redis REST (obligatorio en env).
  Un volcado de Redis sin las variables de entorno no revela los secretos. Al cambiar la clave el panel
  avisa de que hay que volver a introducir los secretos.
- **Contraseñas.** scrypt (N=16384, r=8, p=1) con sal aleatoria y comparación en tiempo
  constante. La contraseña del panel tiene prioridad sobre `ADMIN_PASSWORD` de env. Cambiar la contraseña
  incrementa la versión de autorización (`av`) — todas las demás sesiones con cookie se invalidan
  de inmediato y la actual se reemite. El acceso por contraseña está limitado a 10 intentos fallidos en 10 minutos.
- **Sesiones.** Cookie `HttpOnly; SameSite=Lax; Secure` firmada con HMAC (clave HKDF)
  durante 7 días; logout revoca la sesión concreta mediante la denylist de `sid` en Redis (las cookies antiguas sin `sid` requieren volver a iniciar sesión). Los derechos `global` y el acceso a los chats no se toman de la cookie, sino que se calculan en
  cada solicitud según la configuración actual y la API de Telegram — quitar de `ADMIN_IDS` o
  degradar en un chat surte efecto de inmediato.
- **Mini App.** `initData` se verifica con HMAC-SHA256 con una clave derivada de
  `BOT_TOKEN` y la vigencia de `auth_date` (24 horas). No se usan enlaces de un solo uso
  con tokens — el token de acceso no aparece en la URL ni en el historial.
- **Configuración inicial.** El asistente está protegido por el código de primer acceso: `FIRST_RUN_PASSWORD` →
  `SETUP_SECRET`/`CRON_SECRET` → `2468` solo en development/test o con `ALLOW_DEFAULT_FIRST_RUN_CODE=1` (en producción se requiere un código explícito en env). El código se verifica en
  tiempo constante antes de crear el propietario. La clave de configuración se ocupa de forma atómica
  (`SET NX`), por lo que solo una solicitud puede convertirse en propietario; el asistente solo está disponible mientras
  no exista ningún método de acceso; una llamada repetida devuelve `409`. El número de intentos está
  limitado (20 por 10 minutos por IP). En producción el código `2468` está desactivado; el código local está publicado y protege
  solo de un visitante accidental — para protección real sustitúyelo con una variable de
  entorno o termina la configuración justo después del despliegue.
- **Webhook.** El secreto del webhook es obligatorio para aplicarlo; cada solicitud entrante se compara
  con él en tiempo constante. Si el secreto no está configurado, `/api/webhook` responde 503 y no
  procesa actualizaciones (fail-closed). Para `/api/setup` y `/api/cron` se usa el secreto
  de configuración (o el secreto del webhook). La forma principal es la cabecera `X-Cron-Secret` con el secreto como valor (sin `Bearer`); también se aceptan `X-Setup-Secret` y `Authorization: Bearer <secret>`, y para cron es obligatorio `POST`. Por compatibilidad, la forma antigua `GET /api/cron/ads?secret=…` se acepta temporalmente (se desactiva con `CRON_LEGACY_QUERY=0`); para `/api/setup` y el secreto de configuración solo se usan cabeceras.
- **Validación.** `appUrl` — solo `http(s)` sin usuario/contraseña; token — por formato y
  `getMe`; secretos — `[A-Za-z0-9_-]{8,256}`; IDs de administradores — estrictamente numéricos.
  Todas las respuestas de la API se envían con `Cache-Control: no-store`.
- **Sin secretos en los registros.** Los errores de red/Telegram al comprobar el token y el estado del
  webhook se devuelven anonimizados (sin URL con el token).

## Solución de problemas

| Problema | Qué comprobar |
| --- | --- |
| Al abrir `/admin` aparece el asistente de primer arranque | El panel aún no está configurado. Introduce el código de primer acceso: `FIRST_RUN_PASSWORD`/`SETUP_SECRET` de env (obligatorio en producción; en local por defecto `2468`). Si el panel ya se configuró desde otro dispositivo — pulsa «Entrar con contraseña» |
| El asistente no acepta `2468` | En producción el código por defecto está desactivado — define `FIRST_RUN_PASSWORD`/`SETUP_SECRET`. O el panel ya está configurado |
| Olvidaste la contraseña del administrador | Entra mediante Telegram (`/admin` en el bot si tu ID está en `ADMIN_IDS` y el token está definido) y define una nueva contraseña en «Bot y acceso», o define `ADMIN_PASSWORD` en env |
| No se puede iniciar sesión con contraseña | En el panel hay una contraseña definida — solo vale esa (la variable de entorno `ADMIN_PASSWORD` se ignora). Comprueba HTTPS (cookie `Secure`), límite de intentos (10 en 10 minutos) |
| El bot no reacciona a los mensajes | ¿Token definido en el panel? ¿Modo privacidad desactivado (`/setprivacy`) o el bot es admin? ¿Webhook aplicado (estado en «Bot y acceso»)? |
| Los ajustes no se guardan / estadísticas vacías en Vercel | No están definidas las variables de Redis. En el panel habrá una advertencia, `/api/setup` devolverá `"storage": "memory"` |
| Tras guardar el token el webhook no se aplicó | Comprueba «URL pública» — se requiere HTTPS. En Vercel se rellena automáticamente; para desarrollo local hace falta un túnel |
| El webhook recibe 403 | El secreto del webhook en Telegram no coincide con el guardado en el panel. Pulsa «Aplicar webhook» (o guarda los ajustes de nuevo) |
| «No se pudieron descifrar los secretos guardados» | Cambió `CONFIG_ENCRYPTION_KEY` / `SESSION_SECRET` / el token de Redis REST. Vuelve a introducir el token del bot, los secretos y una nueva contraseña |
| `/api/setup` o `/api/cron` responden 403 | Secreto incorrecto o ausente en la cabecera. Envía `X-Cron-Secret: <secreto>` (o `X-Setup-Secret`, o `Authorization: Bearer <secreto>`) con el secreto de configuración del panel (o `SETUP_SECRET`/el secreto del webhook si no está definido); los endpoints cron requieren POST. En cron-job.org comprueba Advanced → Headers: Name = `X-Cron-Secret`, Value = el secreto sin `Bearer` ni comillas |
| El captcha no funciona | El bot no tiene el derecho «Restringir miembros», o el timeout es menor de 35 s (se eleva a 35 automáticamente) |
| `/purge` no eliminó todo | Telegram solo permite eliminar mensajes de menos de 48 horas; el límite del comando es 100 mensajes |

## Licencia

[MIT](LICENSE)
