# 🛡️ Telegram AntiSpam Bot

**English** | [Русский](README.ru.md) | [Español](README.es.md)

A full-featured Telegram moderation bot with a web control panel. It deploys to Vercel
from GitHub, stores settings in Upstash Redis (Vercel KV), and the admin panel opens as a
Telegram Mini App directly from the bot chat (or in a browser with a password).

**The bot token, secrets, administrators, password, and application URL are configured
right in the admin panel** — no need to hardcode them or manually edit Vercel environment
variables. The bot token is write-only: it is accepted by the server, encrypted, and never
returned to the panel, API, or logs.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fzp6ahp%2Ftelegram-antispam-bot&env=UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN&envDescription=Upstash%20Redis%20REST%20URL%20and%20token)

> UI labels below are given in English with the original Russian label in «quotes» because
> the current web interface is in Russian.

## Features

- **Configured from the admin panel** — bot token, secrets, `APP_URL`, administrator list,
  and login password are set in the **Bot & Access** («Бот и доступ») tab. The token is
  verified via `getMe`, encrypted (AES-256-GCM), and never displayed after saving.
- **First-run protection with a code** — the setup wizard on `/admin` first asks for the
  **first-run code** (default `2468` locally; in production `FIRST_RUN_PASSWORD`/`SETUP_SECRET`
  is required) and only then creates the administrator password. You can paste the bot token
  right away and the webhook will be configured automatically. Two simultaneous setup
  requests cannot both claim the panel (atomic `SET NX` in Redis).
- **Link filter** — `http(s)://`, protocol-less domains, `www.`, invite links
  `t.me/+…`, e-mail, and (optionally) `@username`. Domain allowlist including subdomains.
- **Stop words** — plain words/phrases (substring matching for word forms) or regular
  expressions. Text is normalized: Latin lookalikes (`a`, `e`, `o`, `p`, `c`…), `ё`,
  Ukrainian letters, and zero-width characters cannot bypass the filter.
- **Anti-flood** — N messages within M seconds; **duplicates** — the same text repeated K times.
- **CAPS** — percentage of uppercase letters; **emoji spam** — more than N emojis in a message.
- **Channel forwards** — removal of forwarded advertising posts.
- **Messages sent as channels** — if a member writes as their own channel
  (`sender_chat` differs from the chat), the message is deleted and the channel is blocked via
  `banChatSenderChat` (anonymous admins and linked-channel auto-posts are not touched).
- **External spam databases** — parallel checks of new members against **CAS**
  (Combot Anti-Spam, global database; free API key required) and **LOLS** (@LolsBot,
  Russian-language database, no key required) on join and in the sandbox; 1.8 s timeout,
  Redis cache for 1–60 minutes, fail-open when an API is unavailable.
- **Newbie sandbox** — after joining and passing the captcha, a member stays untrusted until
  they send N "clean" messages (3 by default): re-check against the databases, ban on
  links/@mentions/premium emojis (entities), forwards, long messages,
  voice notes/circles/contacts/polls, and bio checks for links + stop words. After that the
  member becomes trusted and only the regular filters apply.
- **Newbie captcha** — "I'm not a robot" button or "tap the right emoji"; the member cannot
  post until they pass. Timeout → kick, ban, or simply lift restrictions.
- **Warnings** — automatic and manual; when the limit is reached, the bot applies the
  configured punishment (mute / kick / ban); warnings expire after N days.
- **Violation actions** — delete, warn, mute, kick, ban.
- **Moderation commands** — ban, unban, kick, mute, unmute, warns, chat cleanup,
  pinning messages, chat rules.
- **Reports** — `/report` as a reply to a message; reports and all actions go to the
  configured log channel and to the panel log.
- **Web admin panel** — statistics, a 7-day activity chart, all filter, captcha, welcome,
  and rules settings, the last 100 events, webhook status.
- **Public rules page** — `/rules/<chat_id>`.
- **Scheduled ad posts** (global admins only) — the **Ads** («Реклама») tab:
  text (HTML), photo by URL, link button, pinning, silent delivery,
  auto-deletion after N minutes; schedule once / daily / by weekday /
  every N hours with timezone support; pause/resume, "Send now",
  statistics. Scheduled runs use `/api/cron/ads` (cron-job.org every minute).
- **PWA for smartphones** — the panel installs as an app (home screen icon,
  standalone mode, dark theme, notch-safe layout); Android/Chrome shows an
  "Install app" button, on iPhone use "Share → Add to Home Screen".
- **One bot — many chats** — each chat has its own settings, statistics, and log.
- **Three interface languages** — English (default), Русский, Español. The admin panel has a
  compact `EN / ES / RU` dropdown in the header and on the sign-in/setup screens (browser
  preference, English by default), and each chat has its own interface language for bot
  messages, notifications, the public rules page, and default rules/welcome templates. New
  chats default to English; existing chats keep Russian. Stop words remain one shared list
  and do not change with the interface language; custom rules/welcome text is never overwritten.

## Stack

- [Next.js 16](https://nextjs.org/) (App Router, TypeScript) + [Valibot](https://valibot.dev/) — admin frontend and API.
- [grammY](https://grammy.dev/) — Telegram Bot API.
- [Upstash Redis REST](https://upstash.com/) / Vercel KV — storage for configuration,
  chat settings, statistics, logs, captchas, and anti-flood counters.
- Vercel — hosting for serverless functions and the web application.

Without Redis (locally), an in-process in-memory store is used — convenient for development,
but on Vercel data is not preserved between requests without Redis. Redis REST keys
(`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` /
`KV_REST_API_TOKEN`) are the only required environment variables: they cannot be stored in
Redis itself.

## Project structure

All source modules under `app/`, `components/`, `lib/` and `types/` are TypeScript (`.ts`/`.tsx`); tests and CLI scripts stay `.mjs`. The tree below keeps historical `.js` names for brevity.

```
app/
  api/
    webhook/route.js          POST endpoint for Telegram updates (+ secret_token check)
    setup/route.js            install/remove the webhook using the setup secret
    setup/init/route.js       initial panel setup (owner, password, token)
    cron/route.js             optional external cleanup of expired captchas
    auth/…                    authentication (Telegram Mini App, password, logout, /me)
    admin/chats/…             chat and chat settings API
    admin/system/…            system metadata, saving secrets, webhook (handlers.js; cron status — system/cron/route.js)
    admin/ads/…               ad post API (thin route.js → lib/ads/api-handlers.js)
  admin/page.js               admin panel page
  rules/[chatId]/page.js      public chat rules page
app/styles/                   CSS modules (base, layout, buttons, forms, toggles, login, pwa, sidebar, topbar, navigation, ads, format-toolbar, settings, system, cards, logs, feedback, rules, responsive)
components/
  AdminApp.js                 admin panel shell (logic extracted into admin/useAdmin*.js)
  i18n/                       I18nProvider, LanguageSwitcher (compact EN/ES/RU dropdown)
  admin/                      Sidebar, Topbar, Navigation, AdminMain, AdminContent, AdminAlerts, AdminFallback, AdminHeader, AdminToast, AdminShell, useAdminApp, useAdminShellState, useAdminActions, useSystemSettings, useSystemActions, systemDraft, systemApi, useAdminAuth, useAdminSessionActions, useAdminInit, useAdminChats, useChatActions, useAdminSave, useAdminNavigation
  settings/                   chat settings cards and tabs (STOP, Newbies, Rules, Warnings)
  setup/                      SetupForm, PasswordFields, AdminIdsField, BotTokenField, SetupCodeField, setupValidation
  system/                     "Bot & Access" section cards (token, secrets, CronCard/useCronStatus, WebhookCard/WebhookStatus, access)
  ads/                        AdsTab, AdEditor, ScheduleFields, AdCard, FormattedTextEditor, formatText, useAds, useAdActions, adsApi, adsFormat, adsSerialize
  apiRequest.js               shared JSON API client for the panel (fetch + network error handling)
  overview/                   StatsGrid, OverviewToggles (parts of OverviewTab)
  OverviewTab.js, LogsTab.js, LoginScreen.js, SetupScreen.js, ui.js, PwaRegister.js
public/
  manifest.webmanifest        PWA manifest (home screen icon, standalone mode)
  sw.js                       service worker (shell and static assets; does not cache API)
  icons/                      192/512/maskable/apple-touch-icon icons
lib/
  config.js                   facade: lib/config/{env,validation,crypto,password} (env, AES-256-GCM, scrypt, validation)
  runtime-config.js           facade: lib/runtime-config/{doc,effective,public-info,init,update} (+ setup.js as re-export)
  i18n/                       core.js (locale resolution + t factory), client.js (UI only: common+panel), index.js (full server: common+panel+bot+api), server.js; messages/{common,bot,api}.js + messages/panel/{app,auth,shell,overview,settings,system,ads}.js + messages/panel/settings/{stop,newbies,rules}.js — en/ru/es dictionaries
  errors.js                   AppError, errorCode, localizeError — coded server errors translated at the API boundary
  http.js                     NO_STORE and safe JSON body parsing
  api-response.js             apiError(locale, code, params, status, extra) — single localized API error response helper (code + error, no-store)
  api-auth.js                 shared API guards
  api/chat-access.js          resolveChat: session + chat ID + access for /api/admin/chats/:id
  system-service.js           facade: lib/system-service/{patch,webhook}
  cron/run-captcha-cron.js    processes expired captchas across chats with per-chat error isolation
  rate-limit.js               client IP and attempt counters for login/setup
  async.js                    mapLimit — bounded parallelism (chat access checks)
  backoff.js                  exponential retry delay (ads, captcha)
  setup/                      validation.js and complete.js for initial setup
  bot.js                      entry point getBot/handleUpdate
  bot/                        join, events/ (captcha-callback, chat-lifecycle, member-join, messages), messages/ (service, captcha-gate, moderation, migration, channel-sender, sandbox), helpers/ (targets, replies, panel, actions), commands/ (general, help, info, reports, warnings, moderation→punish→ban/mute, message-actions)
  moderation.js               facade: lib/moderation/{text-analysis,punishments,warnings,filters,violation-notice,apply-violation,event-log}
  moderation/text/            normalize, links, stopwords, content
  captcha.js                  facade: lib/captcha/{store,create,keyboard,restore-retry,callback,expiry,notify,retry-policy,cleanup-cache,metrics,lazy-cleanup,cleanup} + welcome.js
  spamdb.js                   facade: lib/spamdb/{clients,cache,check}
  sandbox.js                  facade: lib/sandbox/{trust,analyze,analyze-message,analyze-bio}
  ads.js                      facade: lib/ads/{schedule,repository,sender,lock,keys,cron-heartbeat}
  ads/time.js, validation.js  schedule/timezones and ad post validation
  ads/delivery.js, deletions.js, manual-send.js, runner.js, process-chat.js, process-ad.js, api-handlers.js, result.js, send-state.js, inflight-admin.js  delivery, deletion queue, manual send, chat/post processing, API handlers, results, idempotency, inFlight inspection
  ads/send-state.js           idempotency keys and send results (message_id/error) for cron and manual sends
  auth.js                     facade: lib/auth/{session,session-token,session-revoke,telegram,access,secrets}
  telegram.js                 facade: lib/telegram/{api,member-cache,permissions}
  webhook-setup.js            facade: lib/webhook-setup/{constants,api,apply}
  store.js                    facade: lib/store/{memory,redis,primitives→kv/cas/scan/sets,locks,json}; cas-check.js — Lua EVAL health check
  chatdata.js                 facade: lib/chatdata/{info,remove,migrate,migration-marker,migration-snapshot,migration-steps,migration-rollback,migration-recover,chat-keys,ad-deletions,stats,logs,warns}
  settings.js                 facade: lib/settings/{constants,sanitize}
  settings/sanitize.js        facade: primitives, normalize, sanitize-settings, merge
  settings/templates.js       default rules/welcome templates, detection and swap on chat language change
  stats.js                    chat statistics and daily counters
docs/
  redis-cas-check.md          Lua EVAL/CAS check instructions and status on real Redis (en / ru / es: redis-cas-check.md, .ru.md, .es.md)
  api-errors.md               API error contract, localization rules, non-localizable responses and the full code catalog (en / ru / es: api-errors.md, .ru.md, .es.md)
scripts/
  set-webhook.mjs             install the webhook from the terminal (npm run setup; requires the webhook secret)
  check-redis-cas.mjs         check Lua EVAL and atomic CAS support in Redis (npm run check:redis-cas)
  recover-migration.mjs       retry migration rollback using the rollbackIncomplete marker (npm run recover-migration -- <oldChatId>)
  ads-inflight.mjs            inspect/reset stuck inFlight/manualInFlight markers (npm run ads:inflight)
  load-env.mjs                load .env.local/.env for CLI scripts
  check-contracts.mjs         post-build check: error codes in dictionaries, source scan, api-errors docs and client bundle (npm run check:contracts)
  build-api-errors.mjs        generates/re-checks docs/api-errors{.md,.ru.md,.es.md} from lib/error-codes.ts, dictionaries and templates (npm run docs:errors[:check])
  api-errors-templates/       per-locale markdown templates for the API error docs generator
  lib/error-code-scan.mjs     shared source scan + docs/catalog checks used by check-contracts and tests/error-codes.test.mjs
  check-scope.cjs             static check of imports/variables + Biome noExplicitAny for TS (npm run lint)
tests/                        node --test autotests (npm test; JSX components via tests/jsx-loader.mjs; interactive UI tests split into tests/ui-interactive-{admin,admin-hooks,ads,setup,i18n,webhook}.test.mjs; route error tests in tests/api-route-errors*.test.mjs)
e2e/                          Playwright smoke tests: admin-auth.spec.mjs (wizard/wrong code + language switch, login/wrong password/429, revoked/expired session) and admin-settings.spec.mjs (save/webhook, independent setup-API seeding), plus mobile Chromium + WebKit iPhone 13; fake Telegram API + helpers.mjs
e2e/fake-telegram-server.mjs  controllable fake Telegram Bot API (errors, /state, /reset)
playwright.config.mjs         Playwright config: desktop, Pixel 7 mobile Chromium and iPhone 13 WebKit projects, each with its own clean next start + fake Telegram API (npm run test:e2e)
tsconfig.json, types/         tsc --noEmit (strict) for lib/, app/, components/ — TypeScript (.ts/.tsx), Valibot schemas (Settings/ConfigDoc/Ad), modular types/domain.ts and types/ui.ts, globalThis/Window declarations, apiError/AppError/auth contracts; npm run typecheck
```

## Quick start: GitHub → Vercel

### 1. Create a bot in Telegram

1. Message [@BotFather](https://t.me/BotFather) → `/newbot` → get the **token**
   (needed in step 5; no need to put it in code or env).
2. Disable privacy mode so the bot sees all group messages:
   `/mybots` → select the bot → **Bot Settings** → **Group Privacy** → **Turn off**
   (or simply make the bot a group administrator — admins receive all messages).

### 2. Connect storage

Create a free **Upstash Redis** database:

- Option A: [console.upstash.com](https://console.upstash.com) → create a Redis → copy
  `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (from the **REST API** section).
- Option B: in Vercel → **Storage / Marketplace** → **Upstash Redis** → connect it to the project.
  The `KV_REST_API_URL` / `KV_REST_API_TOKEN` variables (or `UPSTASH_…`) are picked up automatically.

### 3. Deploy to Vercel

1. The repository is already on GitHub (`zp6ahp/telegram-antispam-bot`). In [Vercel](https://vercel.com/new)
   click **Add New… → Project** and import the repository (your fork if you forked it).
2. Framework Preset is detected as **Next.js**; no build command changes are needed.
3. In **Settings → Environment Variables**, adding Redis keys is enough:

   | Variable | Required | Description |
   | --- | --- | --- |
   | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | ✅ | Or `KV_REST_API_URL` / `KV_REST_API_TOKEN` from Vercel KV |
   | `FIRST_RUN_PASSWORD` | ⬜ / ✅ production | First-run code for the `/admin` wizard. Required in production (otherwise the wizard is disabled); in development/test the default is `2468` (or `ALLOW_DEFAULT_FIRST_RUN_CODE=1`) |
   | `SETUP_SECRET` | ⬜ recommended | Secret for `/api/setup`, `/api/cron`; also used as the first-run code when `FIRST_RUN_PASSWORD` is not set |
   | `CONFIG_ENCRYPTION_KEY` | ⬜ | Separate encryption key for secrets in Redis (if unset, derived from `SESSION_SECRET` / the Redis REST token) |

   Everything else (`BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `ADMIN_IDS`,
   `APP_URL`, `SETUP_SECRET`, password) is configured in the panel. The
   `BOT_TOKEN`, `ADMIN_IDS`, `ADMIN_PASSWORD`, `TELEGRAM_WEBHOOK_SECRET`, `APP_URL`
   variables are still supported as compatibility fallbacks — see the table below.
4. Click **Deploy**. Every subsequent `git push` to `main` automatically triggers a
   Vercel deployment.

### 4. First launch of the panel

Open `https://<your-domain>/admin`.

- If the panel is not configured yet, the **"First run"** («Первый запуск») wizard appears:
  1. Enter the **first-run code** — default **`2468`** locally (in production set
     `FIRST_RUN_PASSWORD`/`SETUP_SECRET`, otherwise the wizard is disabled). The code can be
     replaced with the `FIRST_RUN_PASSWORD` environment variable (or `SETUP_SECRET`/`CRON_SECRET`):
     priority `FIRST_RUN_PASSWORD` → `SETUP_SECRET` → `2468`. If `FIRST_RUN_PASSWORD`/`SETUP_SECRET`
     is set in the environment, `2468` does not work.
  2. Set the administrator password (at least 8 characters), optionally specify your Telegram ID
     and paste the bot token right away. The token is verified via `getMe`, stored
     encrypted, and the webhook is configured automatically (if the application URL is HTTPS).
- After setup, the wizard closes permanently: calling `/api/setup/init` again
  returns `409`, and two simultaneous requests cannot both create the owner.
- ⚠️ **Security note:** in production the default code is disabled; the local `2468` is
  documented, so it only protects against an accidental first visitor, not against someone who
  knows the code. For real protection, set your own `FIRST_RUN_PASSWORD` (or `SETUP_SECRET`)
  in Vercel environment variables, or finish setup right after deployment. An alternative
  without the wizard is to pre-set `ADMIN_PASSWORD` + `ADMIN_IDS`.

If `SETUP_SECRET` / `ADMIN_PASSWORD` / `BOT_TOKEN` were already set in env, the wizard may
not appear — sign in with the `ADMIN_PASSWORD` password or via Telegram (`/admin` in the bot
if `BOT_TOKEN` and `ADMIN_IDS` are set). You can change the password later in the panel.

### External spam databases and newbie sandbox

Configured in the chat tab **"Newbies"** («🧪 Новички»).

**CAS API key (Combot Anti-Spam):** open [combot.org](https://combot.org) via
Telegram → **Settings** → **API key** section (if there is no key — **Reset API key**) →
copy the key → in the panel open **Bot & Access** («⚙️ Бот и доступ») → **Secrets** («Секреты») → **CAS API key
(Combot Anti-Spam)** → paste → **Save**. The key is stored only in encrypted
form and is not shown after saving (like the bot token). Alternative: the `CAS_API_KEY`
environment variable. LOLS (@LolsBot) works for free and needs no key.

Endpoints: `GET https://api.cas.chat/check?user_id=…&api_key=…` (CAS requires a key;
the response is parsed via `result.offender` / `result.banned` / `result === true`),
`GET https://api.lols.bot/account?id=…&quick=1` (response `banned: true` / `scammer: true`).
Requests run in parallel with a 1.8 s timeout; the result is cached in Redis
(`spamdb:<user_id>:<providers>`, where providers are the databases actually queried: `lols`, `cas`,
`lols+cas`; 10 minutes by default); if an API fails/is unavailable, the check does not block
the message (fail-open), and the error is cached for one minute so the chat is not slowed down.

**Logic:**
1. **Joining the chat** (`chat_member` / `new_chat_members`): before the captcha and welcome message,
   the member is checked against the enabled databases. Found → silent ban or kick (configurable);
   the join service message is deleted; the event is written to the log with the "Spam database (CAS / LOLS)" filter.
2. **Captcha / join**: after a successful captcha (or immediately when the captcha is disabled),
   a trust record `trust:<chat_id>:<user_id>` is created: `count = 0`, `trusted = false` (TTL 7 days;
   after reaching `trusted = true` — 30 days; on a repeated `startTrust` the TTL is refreshed).
3. **Sandbox** (while `trusted = false`) — for every message:
   - re-check against CAS/LOLS (respecting the cache — catches "sleeping" spammers);
   - once, on the first message — try to fetch `bio` via `getChat(user_id)`:
     link/`@username` + a stop word from the chat settings → violation (if Telegram does not
     return bio, the check is skipped);
   - **links to other chats and channels** (`t.me/…`, `telegram.me/…`, `telegram.dog/…`,
     `tg://…`, invites) — a separate toggle, works independently of the global link ban;
   - links, `@username`, `custom_emoji` — via `entities`/`caption_entities`
     (`url`, `text_link`, `mention`, `custom_emoji`) and via text/caption;
   - forwards (`forward_origin`), messages longer than `maxMessageLength`, photos, documents,
     videos, animations/GIFs, stickers, audio, voice notes, video circles, contacts, locations,
     places, polls;
   - violation → the action configured in the sandbox settings (by default "delete message"),
     the counter does not grow; a clean message → `count += 1`, and when `messagesToTrust` is reached
     → `trusted = true`, after which only the regular filters apply.
4. **All users**: regular filters (links, stop words, CAPS, emojis, flood,
   duplicates) keep working for trusted members as well; messages sent as other channels
   are deleted and the channel is blocked; edited messages (`edited_message`)
   are checked just like new ones.
5. The sandbox only affects new members who joined after it was enabled —
   old members without a trust record are considered trusted.

### 5. Bot settings in the panel ("Bot & Access")

The tab is available to global administrators (`ADMIN_IDS`, password or Telegram login).
There you can, without editing code or env:

- **Bot token** — a `password` input. After saving, the field is always empty; the API returns
  only the "token set" flag, the source (panel / environment variables), `@username`, and the bot ID.
  An empty field on save means "do not change". A new token is verified via `getMe`.
- **Telegram webhook secret** — generated automatically on first run or with the
  "Generate" button. Used as the webhook `secret_token` and verified on every Telegram
  request. After saving, the secret is hidden.
- **Setup and cron secret (`SETUP_SECRET`)** — passed only in headers: the primary one for cron-job.org is `X-Cron-Secret` with the secret value (no `Bearer`); `X-Setup-Secret` and `Authorization: Bearer <secret>` are also accepted. Headers work for `/api/setup`, `/api/cron` and `/api/cron/ads` (cron endpoints accept POST only). If unset, the webhook secret is used.
  Hints for both secrets and the **"⏰ Cron"** block with a ready URL are in
  **Basic → Bot & Access** («Основные → Бот и доступ»).
- **Public URL (`APP_URL`)** — defaults to the Vercel domain; you can specify your own
  HTTPS domain. Used for the webhook and links in messages.
- **Administrator IDs (`ADMIN_IDS`)** — numeric Telegram IDs; the list from the panel replaces
  the environment variable. Your ID can be obtained with the `/id` command in the bot.
- **New password** — at least 8 characters; stored as a scrypt hash. After changing the password, all
  other sessions end, while the current one is kept.
- **Webhook** — status (connected / not configured / last delivery error, update queue)
  and the "Apply webhook" button. When saving settings with a token and an HTTPS URL,
  the webhook is applied automatically. If you changed the webhook secret or domain manually, click
  "Apply webhook" (or save the settings again).

All changes are saved with the shared "Save" button in the header.

### 6. Add the bot to a group

1. Add the bot to the group and grant it **administrator rights**:
   - **Delete messages** — removing spam and `/purge` messages;
   - **Ban users** — ban, kick, captcha;
   - **Restrict members** — mute and captcha (required for captcha);
   - **Pin messages** — `/pin`, `/unpin` commands.
2. The bot will send a welcome message and appear in the admin panel chat list.

### 7. Signing in to the admin panel

- **Bot owner** (`ADMIN_IDS`): message the bot privately with `/admin` → the
  "🛡️ Open panel" button (Telegram Mini App, automatic login). To sign in with a regular
  browser, use the password set during first run / in the panel.
- **Chat administrator**: in the group send `/settings` → the "Open settings panel" button
  opens a private chat with the bot → `/admin` → panel button. Such an administrator sees and can
  change only the chats where they are an admin; the "Bot & Access" tab and system settings are
  unavailable to them. Browser login is not provided for them — Telegram only.

## Bot commands

| Command | Who can use | What it does |
| --- | --- | --- |
| `/start`, `/help` | everyone | help, your ID |
| `/rules` | everyone | show chat rules and the rules page link |
| `/report [reason]` | everyone | report as a reply to a message (at most once per 30 sec) |
| `/warns [target]` | everyone | list a user's warnings (as a reply or by ID) |
| `/id` | everyone | chat ID, your ID, ID of the replied message author |
| `/admin` | owner / chat admin | web panel login button (in a private chat with the bot) |
| `/settings`, `/panel` | chat admin | link to open the panel in a private chat with the bot |
| `/warn [reason]` | chat admin | issue a warning (as a reply or `ID reason`) |
| `/unwarn`, `/resetwarns` | chat admin | remove the last / all warnings |
| `/ban [reason]`, `/kick [reason]`, `/unban` | chat admin | ban / kick / unban |
| `/mute [duration] [target]`, `/unmute` | chat admin | mute (`10m`, `2h`, `1d`, `1w`) and unmute |
| `/purge` | chat admin | reply to a message: delete everything from it up to the command (up to 100) |
| `/del` | chat admin | delete the message that was replied to |
| `/pin`, `/unpin` | chat admin | pin / unpin a message |
| `/setrules <text>` | chat admin | set chat rules (also available in the panel) |

The target can be the replied message, a `text_mention` (user picked from Telegram
suggestions), or a numeric ID. Telegram does not provide bare `@username` to bots in
groups, so replying to a message or specifying an ID is more reliable.

## How moderation works

1. The bot receives an update via the webhook `POST /api/webhook` (the
   `X-Telegram-Bot-Api-Secret-Token` header is compared with the webhook secret in constant time).
2. Before processing, expired captchas for the chat are removed (lazy cleanup).
3. Commands are handled separately; regular messages pass through filters:
   channel forwards → links → stop words → CAPS → emojis → anti-flood → duplicates.
   The first matching rule wins.
4. Chat administrators (if "Do not touch administrators" is enabled), global admins,
   and users on the trusted list are not checked.
5. Violation: the message is deleted (if "Delete violating messages" is enabled),
   the filter action is applied, statistics, the log, and a log-channel message are written.
6. Warnings are stored with timestamps: when the limit is reached, the punishment from the
   "Warnings" section is applied and the counter resets. Expired warnings
   are not counted.
7. Captcha: a new member is restricted for `timeoutSec` (minimum 35 sec) and receives
   a message with a button. After the correct click, restrictions are lifted and the captcha
   message is deleted. On timeout, `failAction` is applied.
   Expired captchas can also be cleaned by an external cron request `POST /api/cron`.

Telegram limitations: the bot can delete messages no older than 48 hours; captcha and mute
require the "Restrict members" admin right; captcha is not applied to bots
or chat administrators. When a group is upgraded to a supergroup, settings, statistics, and the log
are automatically migrated to the new ID, and the old record is removed. In the chat list and header, a chat's ID is
framed in green when the bot is in the chat and in red when it is not; the header always shows the chat name and
only the framed ID, while the bot username is shown in the chat list description. If the chat list
still contains an inactive record with a red-framed ID (for example, from an old ID), it can be
removed with the "Remove from list" button in the header (for global admins).

## Admin panel sections

The main menu has three section buttons: **⚙️ Basic** («Основные»), **🛡️ Antispam** («Антиспам»),
**📣 Ads** («Реклама») (the last one is for global admins only). The **📊 Overview** («Обзор»)
button is in the top-right corner, next to the chat title. The active section and subsection are
highlighted; subsections open as a second row of buttons; both menus use a unified 3-column grid
with identical button sizes on desktop and mobile.

- **📊 Overview** — counters (messages, violations, warnings, punishments, captcha),
  7-day chart, main toggles, **Chat language** selector, log channel, and trusted users.
- **⚙️ Basic**:
  - **Bot & Access** (global admins) — bot token, webhook/setup secrets,
    CAS API key, `APP_URL`, `ADMIN_IDS`, password change, webhook status;
  - **Rules & Welcome** — chat rules text and new member welcome message;
  - **Log** — the last 100 events.
- **🛡️ Antispam**:
  - **STOP** — links, stop words, CAPS, emojis, channel forwards, and messages
    sent as channels, flood, and duplicates; **Newbies** — captcha, external CAS/LOLS databases, and
    sandbox; **Warnings**.
- **📣 Ads** (global admins) — **Posts & Schedule**: ad/announcement posts
  sent as the bot, schedule, button, pinning, auto-deletion, "Send now".
  The **"⏰ Cron"** block with the URL for cron-job.org is in **⚙️ Basic → Bot & Access**.

The pinned header always shows the selected chat name and only its ID in a colored frame: green when the
bot is in the chat, red when it is not. The chat list in the sidebar shows the same ID frame and the bot
`@username` next to it. The compact `EN / ES / RU` language dropdown is in the header and on the
sign-in/setup screens.

When there are unsaved changes, the "Save" button in the pinned header turns blue and becomes active;
when everything is saved, it is green and shows "Saved ✓". "Save" sends both chat settings and system
settings (if they were changed) to the server; "Reset" restores the last saved values. The header stays
at the top of the screen on desktop and mobile/PWA.

## Usage guide

This section explains where to fill in each setting and how to use the panel every day.

### 1. Signing in and roles

- **Global administrators** (`ADMIN_IDS` or password login) see all chats, can open **Basic → Bot & Access**, manage ads, and remove chats from the list.
  - In Telegram: send `/admin` to the bot in a private chat → tap **Open panel** (the Mini App signs you in automatically).
  - In a browser: open `https://<your-domain>/admin` and enter the administrator password.
- **Chat administrators** get a button after sending `/settings` in the group. They open the panel through Telegram only and see only the chats where they are administrators; **Bot & Access** and system settings are hidden from them.
- **Sign out:** use **Sign out** at the bottom of the sidebar.
- **First visit:** if the panel is not configured, `/admin` opens the **First run** wizard. Enter the first-run code (`FIRST_RUN_PASSWORD` or `SETUP_SECRET`; in local dev/test the default is `2468`), create a password (at least 8 characters), optionally add your Telegram ID and bot token, and finish. The wizard can be completed only once; a second `/api/setup/init` returns `409`.

### 2. Header, chat list and languages

- The **header is pinned** at the top on desktop, mobile, and PWA. It always shows the selected chat name (on every tab, including Bot & Access) and a single line with the chat ID in a colored frame:
  - **green** — the bot is in the chat;
  - **red** — the bot is not in the chat.
  Hovering the frame shows the full ID and status. If no chat is selected, the header shows the panel title and a hint to choose a chat.
- The **chat list in the sidebar** shows the chat title, the same colored ID frame, and the bot `@username` (long names are truncated with an ellipsis). Hovering a chat shows title, ID, username, and status in a tooltip.
- The **interface language selector** is a compact `EN / ES / RU` dropdown in the header and on the sign-in/first-run screens. It opens under the button and has the same width as the button. The choice applies to the panel interface only, is saved in the browser (`localStorage` + cookie), and defaults to English.
- The **chat language** is set separately in **Overview → Chat language** (`English`, `Русский`, `Español`). It controls bot replies, notifications, log-channel messages, the public `/rules/<chat_id>` page, and default rules/welcome templates. New chats default to English; existing chats keep Russian. Stop words are a shared list and never change with language. When the chat language changes, default rules/welcome templates are translated automatically; custom rules/welcome text is kept as written.
- **Navigation:** the main menu has **Basic**, **Antispam**, and **Ads**; subsections open in the second row. **Overview** is the button at the top right. On mobile the **☰** button opens the chat sidebar.

### 3. Save and Reset

The header buttons work with both chat settings and system settings:

| Button | Meaning |
| --- | --- |
| Blue **Save** (active) | There are unsaved changes. Click to save them. |
| Blue **Saving…** (disabled) | Saving is in progress. |
| Green **Saved ✓** (disabled) | There are no unsaved changes; settings match the server. |
| **Reset** | Restores the chat and system drafts to the last saved values. Active only when there is something to reset; does not change server data. |

- **Save** first saves modified system settings (`PUT /api/admin/system`) and then modified chat settings (`PUT /api/admin/chats/:id`). New password fields are validated before sending. The webhook is re-applied automatically after saving a bot token or webhook changes.
- If a system save fails, the panel switches to **Bot & Access** so the error can be fixed.
- **Ads → Posts & Schedule** has its own editor with **Save post / Create post** and **Cancel**; the header Save button does not save an ad being edited.

### 4. Where to fill in what

| Setting | Where to get it | Where to enter it | Notes |
| --- | --- | --- | --- |
| Redis URL and token | [Upstash Console](https://console.upstash.com) → Redis → **REST API**, or Vercel **Storage / Marketplace** | Vercel **Environment Variables** (or `.env.local`) | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` / `KV_REST_API_TOKEN`. Only storage keys are required in env; without Redis, data is stored in process memory. |
| First-run code | Environment variable | First-run wizard on `/admin` | Set `FIRST_RUN_PASSWORD` (or `SETUP_SECRET` / `CRON_SECRET`) in production; local dev/test default is `2468`. Priority: `FIRST_RUN_PASSWORD` → `SETUP_SECRET` → `2468`. |
| Administrator password | Invent it yourself | First-run wizard or **Basic → Bot & Access → Panel access** | At least 8 characters; stored as a scrypt hash. Changing it ends all other sessions while keeping the current one. |
| Bot token | [@BotFather](https://t.me/BotFather) → `/newbot` | First-run wizard or **Basic → Bot & Access → Telegram bot** | Write-only: verified via `getMe`, encrypted with AES-256-GCM, never returned by API. Leave the field empty to keep the current token. |
| Global administrator IDs | [@userinfobot](https://t.me/userinfobot) or `/id` in the bot | First-run wizard or **Basic → Bot & Access → Panel access** | Numeric Telegram IDs separated by commas or new lines. The panel list overrides the `ADMIN_IDS` env variable. |
| Public application URL | Your HTTPS domain or the Vercel domain | **Basic → Bot & Access → Webhook and application URL** | Leave empty to use the automatic Vercel domain. Telegram webhooks require `https://`. Used for the webhook and links in messages/rules. |
| Telegram webhook secret | Generated automatically or with **Generate** | **Basic → Bot & Access → Secrets** | 8–256 characters: Latin letters, digits, `_`, `-`. Required for `/api/webhook`. After changing, click Save (the webhook is re-applied). Hidden after saving. |
| Setup and cron secret (`SETUP_SECRET`) | Generate or set your own | **Basic → Bot & Access → Secrets** | Used for `/api/setup`, `/api/cron`, `/api/cron/ads` via the `X-Cron-Secret` header with the secret value (primary method); `X-Setup-Secret` and `Authorization: Bearer …` are also accepted. If empty, the webhook secret is used. |
| CAS API key (Combot Anti-Spam) | [combot.org](https://combot.org) via Telegram → **Settings → API key** | **Basic → Bot & Access → Secrets → CAS API key** | Optional; required only for CAS checks. LOLS works without a key. Stored encrypted and write-only. |
| Log channel | Telegram channel ID (`-100…`) or `@channel_username` | **Overview → Logs and trusted users → Log channel ID** | The bot must be an administrator of the channel. All punishments, reports, and captcha events are sent there. |
| Trusted users | Telegram IDs | **Overview → Logs and trusted users → Trusted users** | IDs separated by commas or new lines; these users are never moderated. |
| Chat language | Choose from the list | **Overview → Chat language** | `EN` / `RU` / `ES` (English, Русский, Español). Affects bot messages, the public rules page, and default templates; stop words stay shared. |
| Filters and limits | Your moderation policy | **Antispam → STOP** | Links/domains, stop words (plain or regex), CAPS, emoji, channel forwards/channel senders, flood, duplicates: enable/disable, threshold, action (delete/warn/mute/kick/ban), mute duration. |
| Newbie checks | Your moderation policy | **Antispam → Newbies** | Captcha mode/timeout/fail action, CAS/LOLS checks and cache, sandbox rules (messages to trust, max length, Telegram links, mentions, media, bio, forwards). |
| Bot messages cleanup | Your chat cleanliness preference | **Antispam → Newbies → Cleaning up bot messages** | Auto-delete bot messages in group chats after N minutes (1–10080). Scope: only on join (welcome messages) or all bot service messages (warnings, punishment notices, command replies). Runs on the next update or cron; captcha messages and ads have their own auto-delete; private chats and the log channel are untouched. |
| Rules and welcome | Write your own or use defaults | **Basic → Rules & Welcome** | Rules are shown by `/rules` and at `/rules/<chat_id>`. Welcome supports `{name}`, `{chat}`, `{rules_url}`, `{rules}` and Telegram HTML. Default templates follow the chat language. |
| Warnings | Your moderation policy | **Antispam → Warnings** | Maximum warnings, punishment at limit, mute duration, expiration days. |
| Scheduled ads | Your ad content | **Ads → Posts & Schedule** | Create a post, choose schedule (once/daily/weekly/every N hours), timezone, button, pin, auto-delete; save inside the editor. |
| Ad cron | Copy from the panel | **Basic → Bot & Access → Cron** → paste into [cron-job.org](https://cron-job.org) | URL `https://<domain>/api/cron/ads` (no `?secret=`); method POST, interval 1 minute, in Advanced → Headers set `X-Cron-Secret` = the `SETUP_SECRET` value. The step-by-step guide and copy buttons are in the "⏰ Cron" card. Required for scheduled posts and auto-deletion. |
| Telegram bot rights | Group administrator settings | Group → Administrators → bot permissions | Enable **Delete messages**, **Ban users**, **Restrict members** (captcha/mute), **Pin messages** (optional for `/pin`). Also disable privacy mode in @BotFather or make the bot an admin. |

### 5. First setup checklist

1. Deploy from GitHub to Vercel and add Redis environment variables plus `FIRST_RUN_PASSWORD` (or `SETUP_SECRET`).
2. Open `https://<domain>/admin`, complete the **First run** wizard (code, password, admin ID, optional bot token).
3. In **Basic → Bot & Access**, verify the token is set, the webhook is connected, and `APP_URL` is HTTPS; add the CAS API key if needed.
4. Add the bot to the group and grant administrator rights; the chat appears in the sidebar.
5. Select the chat, set the **chat language** in **Overview**.
6. Configure **Antispam → STOP**, **Newbies**, and **Warnings**; click the blue **Save** and wait for green **Saved ✓**.
7. Configure **Rules & Welcome** and save. Check `/rules` in the group and open the public rules page.
8. Test the bot from a non-administrator account: send a link/stop word, check the captcha flow, run `/id`, `/warns`, `/report`; inspect **Overview** and **Log**.
9. Optional: in **Ads**, create a post, test **Send now**, configure the schedule and add the cron URL to cron-job.org; check the **Cron** card heartbeat.
10. Optional: install the panel as a PWA on your phone and verify the pinned header and the Save button.

### 6. Daily use

- Open **Overview** to check counters and the 7-day chart; open **Log** to see the last 100 events.
- Change settings, watch the Save button turn blue, then click **Save**; the green **Saved ✓** state confirms the server accepted the changes. **Reset** discards local edits only.
- In **Basic → Bot & Access**, check webhook status and the **Cron** heartbeat; apply the webhook manually if you changed the secret or domain.
- In **Ads**, pause/resume posts, edit a post to fix errors, use **Send now** for an immediate test; if a manual send is stuck, use **Reset stuck send**.
- Use Telegram commands (`/warn`, `/ban`, `/mute`, `/purge`, `/report`, etc.) for quick moderation; all actions appear in the log.
- Sign out after using the panel on a shared device.

## Scheduled ad posts

The **"📣 Ads" → "Posts & Schedule"** section is available only to global administrators
(`ADMIN_IDS` / password login). Posts are bound to the chat selected in the sidebar.

A post supports: a panel title, HTML text (`<b>`, `<i>`, `<a href=…>`, `<code>`,
`<blockquote>`), an optional photo by direct URL (then the text becomes a caption of up to 1024
characters), a link button, pinning the message, silent delivery, auto-deletion after
N minutes (0 — never delete). Schedule: **once** (date and time), **daily** (time),
**by weekday** (Mon–Sun + time), **every N hours** (1–168). The timezone is taken from the
browser (IANA, e.g. `Europe/Moscow`) and stored in the schedule; "Next send"
is shown in the browser's local time. Pause/resume, edit, delete, "Send now", and a send counter are
available; Telegram errors are shown in the post card.

**Scheduled runs (required for schedules).** Vercel does not keep background timers, so an
external cron calls a protected endpoint every minute. A ready URL with copy buttons
and step-by-step instructions is in the panel: **⚙️ Basic → Bot & Access → ⏰ Cron**:

```
POST https://<your-domain>/api/cron/ads
X-Cron-Secret: <SECRET>
```

`SECRET` is the "Setup and cron secret" from **Basic → Bot & Access → Secrets**
(if it is not set, the webhook secret is used). `X-Cron-Secret` is the primary and simplest
method: the header value is the secret itself, with no `Bearer` prefix. The `Authorization: Bearer <SECRET>`
and `X-Setup-Secret` headers are also supported.

Setting up in [cron-job.org](https://cron-job.org):
1. **Create cronjob** → **Common** tab: URL `https://<your-domain>/api/cron/ads` (no `?secret=`), Schedule → **Every 1 minute**.
2. **Advanced** tab/section: Request method → **POST**.
3. There, in **Advanced → Headers → Add header**: Name = `X-Cron-Secret`, Value = `<SECRET>` (no `Bearer`, quotes or spaces).
4. **Save**, then **Test run**: expect HTTP 200 and a JSON response like `{"ok":true,...}`.
5. After a minute click Refresh in the **Cron** card — the heartbeat appears. If Test run returns 403, check the header name/value; if 405, POST is not selected.
The endpoint returns JSON `{"ok":true,"sent":N,"failed":M,"skipped":S,"recovered":R,"deleted":K,"chats":C}`
(if the lock is already held by another run — `{"ok":true,"locked":true,...}` with zero counters).
Concurrent runs are protected by a Redis lock; auto-deletions are processed in the same call.
Without cron, scheduled posts are not sent, but the "Send now" button always works.

## Installing on a smartphone (PWA)

The panel is a full web application (PWA): `manifest.webmanifest`, a service worker
(`/sw.js`), 192/512/maskable icons and apple-touch-icon, `viewport-fit=cover` and safe-area
padding for the notch. The service worker does not cache API responses — only the shell and static assets.

- **Android / Chrome / Edge:** open `https://<domain>/admin` → browser menu ⋮ →
  **"Install app"** (or tap the floating **"📲 Install app"** button,
  which appears when the browser offers installation). An "AntiSpam Bot" icon appears on the home
  screen; the app opens full-screen without an address bar.
- **iPhone / iPad (Safari):** open `https://<domain>/admin` → **"Share"** button →
  **"Add to Home Screen"** → **"Add"**. Launch from the home screen icon.
- **Telegram:** the same functionality is already available as a Mini App — `/admin` in a private chat with the bot
  → the "Open panel" button. Login is automatic, no password.
- Signing in to the installed app uses the same password (the session is stored in a cookie for 7 days).
  Updates are fetched automatically on the next open (network-first for pages).

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | ✅ | Upstash Redis REST — configuration and data storage |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | ✅ (alternative) | Vercel KV integration variables |
| `CONFIG_ENCRYPTION_KEY` | ⬜ | Secret encryption key (AES-256-GCM). If unset — derived from `SESSION_SECRET`, then from the Redis REST token |
| `FIRST_RUN_PASSWORD` | ⬜ / ✅ production | First-run code for the `/admin` wizard (takes priority over `SETUP_SECRET`). Required in production; in development/test the default is `2468` |
| `FIRST_RUN_PIN` | ⬜ | Alias for `FIRST_RUN_PASSWORD` (compatibility) |
| `SETUP_SECRET` | ⬜ recommended | Secret for `/api/setup` and `/api/cron`, and the first-run code if `FIRST_RUN_PASSWORD` is not set |
| `ALLOW_DEFAULT_FIRST_RUN_CODE` | ⬜ dev/test only | `1` allows the first-run code `2468` outside development/test (not recommended in production) |
| `SESSION_REVOKE_CACHE_TTL_MS` | ⬜ | TTL of the negative cache of active sessions in ms. Default `1000` (revocation from another instance applies within ≤1 s); `0` — check Redis on every request. Sensitive operations (`PUT /api/admin/system`, `POST /api/admin/system/webhook`) always use `fresh: true` bypassing the cache |
| `SESSION_REVOKE_FAIL_CLOSED` | ⬜ | `1` — treat a session as invalid when Redis is unavailable (fail-closed); `0` — allow fail-open. If unset: fail-closed in production, fail-open locally. Example: `SESSION_REVOKE_FAIL_CLOSED=1` |
| `CAPTCHA_CLEANUP_DISTRIBUTED` | ⬜ | `1` — publish lazy captcha cleanup invalidation to Redis (`captcha:cleanup:invalidate:<chatId>`, TTL 60 s) and daily metric counters `captcha:cleanup:metrics:<YYYY-MM-DD>:published|consumed` (TTL 7 days), so other instances check the map immediately; default is a local 15 s cache |
| `RATE_LIMIT_FAIL_CLOSED` | ⬜ | `1` — always block login/setup when Redis is unavailable; `0` — always use the local memory fallback. If unset: fail-closed is enabled in production (`NODE_ENV=production` or `VERCEL_ENV=production`), memory fallback locally. Production example: `RATE_LIMIT_FAIL_CLOSED=1`; for staging debugging: `RATE_LIMIT_FAIL_CLOSED=0` |
| `ALLOW_REDIS_CAS_FALLBACK` | ⬜ | `1` — allow the non-atomic CAS fallback (GET+DEL/EXPIRE) when Lua EVAL is unsupported. Disabled by default: CAS/locks throw `REDIS_LUA_UNSUPPORTED`. Check: `npm run check:redis-cas`; if Lua is unsupported, enable `ALLOW_REDIS_CAS_FALLBACK=1` as a temporary measure or switch to a Redis that supports Lua |
| `BOT_TOKEN` | ⬜ fallback | Bot token; a value saved in the panel takes priority |
| `TELEGRAM_BOT_TOKEN` | ⬜ fallback | Alias for `BOT_TOKEN` |
| `TELEGRAM_WEBHOOK_SECRET` | ⬜ fallback | Webhook secret; during initial setup it is reused and saved in the panel |
| `ADMIN_IDS` | ⬜ fallback | Global administrator IDs; the list from the panel replaces the variable |
| `ADMIN_ID` | ⬜ fallback | Alias for `ADMIN_IDS` (one or more IDs) |
| `ADMIN_PASSWORD` | ⬜ fallback | Browser admin panel password (active until a password is set in the panel) |
| `CAS_API_KEY` | ⬜ fallback | CAS (Combot Anti-Spam) API key; the panel's "Bot & Access" → "CAS API key" takes priority |
| `APP_URL` | ⬜ fallback | Public URL; otherwise `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` is used |
| `NEXT_PUBLIC_APP_URL` | ⬜ fallback | Alias for `APP_URL` |
| `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` | ⬜ auto | Detected by Vercel automatically for the public URL |
| `VERCEL_ENV` / `NODE_ENV` | ⬜ auto | Determine production mode (including fail-closed rate-limit by default and `Secure` cookie) |
| `SESSION_SECRET` | ⬜ | Can be used as key material (secret encryption and session signing) |
| `CRON_SECRET` | ⬜ | Alias for `SETUP_SECRET` (Vercel Cron compatible) |
| `CRON_LEGACY_QUERY` | ⬜ | `0` — disables the temporary legacy cron auth via `GET ?secret=` (after switching cron-job.org to `POST` + `X-Cron-Secret` header) |
| `OBSERVABILITY_WEBHOOK_URL` / `OBSERVABILITY_TOKEN` | ⬜ | External JSON sink for metrics and alerts (webhook errors spike, stale/failed cron) and its bearer token; Vercel Log Drains also ingests JSON logs |
| `ALERT_WEBHOOK_ERRORS` / `ALERT_WEBHOOK_WINDOW_MS` | ⬜ | Webhook error spike alert threshold (default 10 errors per 60000 ms) |
| `HEALTH_CRON_STALE_MS` / `ALERT_CRON_COOLDOWN_MS` | ⬜ | Cron staleness threshold for `/api/health` (150000 ms) and alert cooldown (300000 ms) |

**Value priority:** panel (Redis) → environment variables → Vercel auto-detection.
Secrets from environment variables are never returned by the API; the panel shows
only the source ("saved in the panel" / "from environment variables" / "not set").

## HTTP API

| Method and path | Purpose |
| --- | --- |
| `POST /api/webhook` | Receive Telegram updates (only with the correct secret token) |
| `GET/POST/DELETE /api/setup` | Install / reset pending updates / remove the webhook and commands (`X-Cron-Secret` or `X-Setup-Secret` / `Authorization: Bearer <SETUP_SECRET>`) |
| `POST /api/cron` | Process expired captchas in all chats (optional; `X-Cron-Secret` = `SETUP_SECRET`) |
| `POST /api/cron/ads` | Send scheduled ad posts and run auto-deletions (cron-job.org every minute; `X-Cron-Secret` = `SETUP_SECRET`) |
| `GET /api/health` | Public monitoring health-check: `503` if cron heartbeat is stale or the last run failed |
| `GET /api/admin/ads?chatId=…` | List a chat's ad posts (global admins only) |
| `POST/PUT/DELETE /api/admin/ads` | Create / update / delete an ad post |
| `POST /api/admin/ads/send` | "Send now" for the selected post |
| `POST /api/setup/init` | Initial panel setup (one-time, `SET NX`, rate-limited) |
| `POST /api/auth/telegram` | Telegram Mini App `initData` login, sets a session cookie |
| `POST /api/auth/login` | Password login (rate-limit 10 attempts / 10 min per IP) |
| `POST /api/auth/logout` | Sign out |
| `GET /api/auth/me` | Current user, available chats, first-run indicator |
| `GET /api/admin/chats` | List of available chats |
| `GET /api/admin/chats/:id` | Chat settings, statistics, and log |
| `PUT /api/admin/chats/:id` | Save chat settings (`{ "settings": { … } }`) |
| `DELETE /api/admin/chats/:id` | Remove a chat record from the list (global admins only) |
| `GET /api/admin/system` | System metadata and webhook status (no secrets) |
| `GET /api/admin/system/cron` | Status of the last ad cron run (global admins only) |
| `PUT /api/admin/system` | Save token/secrets/`APP_URL`/`ADMIN_IDS`/password; secrets are not returned |
| `POST /api/admin/system/webhook` | Apply the webhook using the saved token and secret |

## Local development

```bash
npm install
cp .env.example .env.local     # at minimum fill in Redis (or leave empty — memory store will be used)
npm run dev                    # http://localhost:3000/admin — first-run wizard (code 2468)
```

Without Redis, settings (including the token) live in process memory and are reset on restart —
a free Upstash instance is better for a full test. For Telegram to deliver updates
to your local machine, you need a public HTTPS tunnel (e.g.
`cloudflared tunnel --url http://localhost:3000`): put it in the "Public URL" field
in the panel and click "Apply webhook". Alternative — `npm run setup` with `.env.local`
(`BOT_TOKEN`, `APP_URL`, `TELEGRAM_WEBHOOK_SECRET`; the webhook secret is required — without it
the script exits with an error, and `/api/webhook` rejects requests). The script takes settings
from the panel (Redis) if they are saved there, otherwise from environment variables.

Recovering from a failed migration rollback: if `rollbackIncomplete: true` remains in the `chat:migration:<oldId>` marker,
the snapshot is stored at `chat:migration-snapshot:<oldId>`; a repeated safe rollback is started with
`npm run recover-migration -- <oldChatId>` (or `recoverIncompleteMigration(oldChatId)` from `lib/chatdata.js`).

Redis CAS check (Lua EVAL): `npm run check:redis-cas` — verifies `EVAL`, compare-and-del, and compare-and-expire on a temporary key; if Lua is unsupported it hints at `ALLOW_REDIS_CAS_FALLBACK=1`. For production/staging run it with real `UPSTASH_REDIS_REST_URL`/`TOKEN`. Details and status — in [`docs/redis-cas-check.md`](docs/redis-cas-check.md) (the real Upstash check passed on 2026-12-23: Lua EVAL and CAS work); CI includes a step and a separate `Redis CAS check` workflow (they run when the `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` secrets are configured).

Example limits and session settings:
```bash
# production: block login/setup when Redis is unavailable (enabled by default anyway)
RATE_LIMIT_FAIL_CLOSED=1
# staging: allow local memory fallback for debugging
RATE_LIMIT_FAIL_CLOSED=0
# check session revocation in Redis on every request (no 1-second cache)
SESSION_REVOKE_CACHE_TTL_MS=0
# temporarily allow non-atomic CAS if Redis does not support Lua
ALLOW_REDIS_CAS_FALLBACK=1
```

API error contract: [`docs/api-errors.md`](docs/api-errors.md) — response shape `{ ok: false, code, error }`, localization rules, non-localizable service responses and the full catalog from `lib/error-codes.ts`. CI checks it with `npm run check:contracts` after the build.

Build check: `npm run build`.
Code checks and tests: `npm run lint` (check-scope for tests/scripts + Biome `noExplicitAny` for TypeScript), `npm run typecheck`, `npm test`, `npm run test:coverage`, `npm run test:coverage:components`, `npm run test:e2e` (including CSP and axe a11y), `npm run bench:webhook` (autotests live in `tests/` and run
via built-in `node --test` + JSX loader; overall report thresholds 80/90/80, components — 80/90/80; CI — `.github/workflows/ci.yml`).
E2E smoke: `npm run test:e2e` (Playwright desktop + Pixel 7 mobile Chromium + iPhone 13 WebKit projects; requires a prior `npm run build`; locally install browsers with `npx playwright install chromium webkit` and optionally use `PLAYWRIGHT_CHANNEL=chrome` for Chromium projects; in CI Chromium and WebKit are installed automatically, their cache is keyed by `package-lock.json`, and failed runs upload `playwright-report/` and `test-results/`). Contract/bundle check: `npm run check:contracts` (after build). API docs regenerate/check: `npm run docs:errors` / `npm run docs:errors:check` (also in CI).

## Advertising and captcha diagnostics

- **Stuck ad markers:**
  ```bash
  npm run ads:inflight                       # list all inFlight/manualInFlight
  npm run ads:inflight -- <chatId>           # only for a chat
  npm run ads:inflight -- --clear <chatId> <adId>  # reset markers and result keys
  ```
  Example clear output:
  ```text
  $ npm run ads:inflight -- --clear -1001234567890 3f2a1b4c-...
  ✅ Маркеры поста 3f2a1b4c-... в чате -1001234567890 сброшены (были: да).
  ```
  Stale `inFlight` markers without a result older than 30 minutes are automatically reset and retried in `processDueAds`; fresh unknown markers are still skipped to avoid duplicate sends. Manual `manualInFlight` markers are restored from the result in the background or cleared by a 10-minute TTL. When `skipped >= 3` in a row, the heartbeat and `CronCard` show an alert.
- **Lazy captcha cleanup:** a local cache of 15 s is used by default. With `CAPTCHA_CLEANUP_DISTRIBUTED=1`, changing the captcha map publishes an invalidation key to Redis (`captcha:cleanup:invalidate:<chatId>`, TTL 60 s), and other instances check the map immediately:
  ```bash
  CAPTCHA_CLEANUP_DISTRIBUTED=1 npm run dev
  # or in .env.local / Vercel environment variables
  ```
  The `published/consumed` counters live in `lib/captcha/metrics.js`: locally available via `getCaptchaCleanupMetrics()`, in distributed mode via `readCaptchaCleanupMetrics()`; in Redis they rotate daily (`captcha:cleanup:metrics:<YYYY-MM-DD>:*`) with a 7-day TTL. When an invalidation is consumed, a warning with the total count is written to the log.

## Security

- **Bot token — write-only.** It is accepted only in `PUT /api/admin/system` (and in the
  first-run wizard), verified via `getMe`, encrypted with AES-256-GCM, and stored
  in Redis only as ciphertext. Neither `GET /api/admin/system`, `PUT`,
  `/api/auth/me`, nor errors/logs contain its value. After saving, the input field is
  cleared; responses contain only `botTokenSet`, the source, `@username`, and the bot ID.
- **Secret encryption.** The token, webhook/setup secrets, and the scrypt password hash are stored in
  one encrypted blob (AAD, random IV). The key is derived via HKDF from
  `CONFIG_ENCRYPTION_KEY` → `SESSION_SECRET` → the Redis REST token (required in env).
  A Redis dump without the environment variables does not reveal secrets. When the key changes, the panel
  reports that secrets need to be re-entered.
- **Passwords.** scrypt (N=16384, r=8, p=1) with a random salt and constant-time
  comparison. The panel password takes priority over the `ADMIN_PASSWORD` env variable. Changing the password
  increments the auth version (`av`) — all other cookie sessions are invalidated immediately,
  while the current one is reissued. Password login is limited to 10 failed attempts per 10 minutes.
- **Sessions.** An HMAC-signed (HKDF key) `HttpOnly; SameSite=Lax; Secure` cookie
  valid for 7 days; logout revokes the specific session via a `sid` denylist in Redis (old cookies without `sid` require signing in again). `global` rights and chat access are not taken from the cookie; they are computed on
  every request from the current configuration and Telegram API — removing a user from `ADMIN_IDS` or
  demoting them in a chat takes effect immediately.
- **Mini App.** `initData` is verified via HMAC-SHA256 with a key derived from
  `BOT_TOKEN` and the `auth_date` lifetime (24 hours). One-time token links are not
  used — the access token never appears in URLs or browser history.
- **Initial setup.** The wizard is protected by the first-run code: `FIRST_RUN_PASSWORD` →
  `SETUP_SECRET`/`CRON_SECRET` → `2468` only in development/test or with `ALLOW_DEFAULT_FIRST_RUN_CODE=1` (production requires an explicit env code). The code is verified in
  constant time before creating the owner. The configuration key is claimed atomically
  (`SET NX`), so only one request can become the owner; the wizard is available only while
  no login method exists; a repeated call returns `409`. The number of attempts is
  limited (20 per 10 minutes per IP). The `2468` code is disabled in production; the local code is documented and protects
  only against an accidental visitor — for real protection override it with an environment
  variable or finish setup right after deployment.
- **Webhook.** The webhook secret is required for applying it; every incoming request is compared
  against it in constant time. If the secret is not configured, `/api/webhook` returns 503 and does not
  process updates (fail-closed). For `/api/setup` and `/api/cron`, the setup secret (or webhook
  secret) is used. The primary way is the `X-Cron-Secret` header with the secret value (no `Bearer`); `X-Setup-Secret` and `Authorization: Bearer <secret>` are also accepted, and cron endpoints require `POST`. For backward compatibility the old `GET /api/cron/ads?secret=…` form is temporarily accepted (disable with `CRON_LEGACY_QUERY=0`); the setup secret and `/api/setup` accept headers only.
- **Validation.** `appUrl` — only `http(s)` without credentials; token — format check and
  `getMe`; secrets — `[A-Za-z0-9_-]{8,256}`; administrator IDs — strictly numeric.
  All API responses are sent with `Cache-Control: no-store`.
- **No secrets in logs.** Network/Telegram errors when checking the token and webhook
  status are returned sanitized (no URLs with the token).

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The first-run wizard appears on `/admin` | The panel is not configured yet. Enter the first-run code: `FIRST_RUN_PASSWORD`/`SETUP_SECRET` from env (required in production; default `2468` locally). If the panel was already configured from another device — click "Sign in with password" |
| The wizard rejects `2468` | In production the default code is disabled — set `FIRST_RUN_PASSWORD`/`SETUP_SECRET`. Or the panel is already configured |
| Forgot the administrator password | Sign in via Telegram (`/admin` in the bot if your ID is in `ADMIN_IDS` and the token is set) and set a new password in "Bot & Access", or set `ADMIN_PASSWORD` in env |
| Cannot sign in with password | A password is set in the panel — only it is valid (the `ADMIN_PASSWORD` env variable is ignored). Check HTTPS (`Secure` cookie), attempt limit (10 per 10 minutes) |
| Bot does not react to messages | Is the token set in the panel? Is privacy mode disabled (`/setprivacy`) or is the bot an admin? Is the webhook applied (status in "Bot & Access")? |
| Settings are not saved / statistics are empty on Vercel | Redis variables are not set. The panel shows a warning, `/api/setup` returns `"storage": "memory"` |
| Webhook was not applied after saving the token | Check "Public URL" — HTTPS is required. On Vercel it is filled automatically; for local development a tunnel is needed |
| Webhook returns 403 | The webhook secret in Telegram does not match the one saved in the panel. Click "Apply webhook" (or save the settings again) |
| "Failed to decrypt saved secrets" | `CONFIG_ENCRYPTION_KEY` / `SESSION_SECRET` / Redis REST token changed. Re-enter the bot token, secrets, and a new password |
| `/api/setup` or `/api/cron` return 403 | Wrong or missing header secret. Send `X-Cron-Secret: <secret>` (or `X-Setup-Secret`, or `Authorization: Bearer <secret>`) with the setup secret from the panel (or `SETUP_SECRET`/webhook secret if it is not set); cron endpoints require POST. In cron-job.org check Advanced → Headers: Name = `X-Cron-Secret`, Value = secret without `Bearer` or quotes |
| Captcha does not work | The bot lacks the "Restrict members" right, or the timeout is less than 35 sec (raised to 35 automatically) |
| `/purge` did not delete everything | Telegram only allows deleting messages younger than 48 hours; the command limit is 100 messages |

## License

[MIT](LICENSE)
