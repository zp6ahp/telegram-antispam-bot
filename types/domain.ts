// Доменные типы AntiSpam Bot. Модуль типов: импортируются явно (`import type { ... } from '@/types/domain.ts'`).

// ---------- Settings (выводятся из Valibot-схемы: single source of truth) ----------
export type AsbSettings = import('../lib/settings/schema.ts').Settings;
export type AsbSettingsSection = import('../lib/settings/schema.ts').SettingsSection;
export type AsbLocale = import('../lib/settings/options.ts').Locale;
export type AsbFilterAction = import('../lib/settings/options.ts').FilterAction;
export type AsbWarnAction = import('../lib/settings/options.ts').WarnAction;
export type AsbLinksSettings = AsbSettings['links'];
export type AsbStopWordsSettings = AsbSettings['stopWords'];
export type AsbFloodSettings = AsbSettings['flood'];
export type AsbDuplicatesSettings = AsbSettings['duplicates'];
export type AsbCapsSettings = AsbSettings['caps'];
export type AsbEmojiSettings = AsbSettings['emoji'];
export type AsbForwardsSettings = AsbSettings['forwards'];
export type AsbSpamDbSettings = AsbSettings['spamDb'];
export type AsbSandboxSettings = AsbSettings['sandbox'];
export type AsbCaptchaSettings = AsbSettings['captcha'];
export type AsbWelcomeSettings = AsbSettings['welcome'];
export type AsbWarningsSettings = AsbSettings['warnings'];
export type AsbRulesSettings = AsbSettings['rules'];
export type AsbBotCleanupSettings = AsbSettings['botCleanup'];

// ---------- Telegram ----------

export type AsbChatId = number | string;

export interface AsbTelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface AsbTelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
  permissions?: Record<string, boolean | undefined>;
}

export interface AsbMessageEntity {
  type?: string;
  offset?: number;
  length?: number;
  url?: string;
  user?: AsbTelegramUser;
}

export interface AsbTelegramMessage {
  message_id: number;
  text?: string;
  caption?: string;
  from?: AsbTelegramUser;
  chat?: AsbTelegramChat;
  sender_chat?: AsbTelegramChat;
  date?: number;
  edit_date?: number;
  reply_to_message?: AsbTelegramMessage;
  entities?: AsbMessageEntity[];
  caption_entities?: AsbMessageEntity[];
  forward_origin?: { type?: string; [key: string]: unknown };
  forward_from?: AsbTelegramUser;
  forward_from_chat?: AsbTelegramChat;
  forward_sender_name?: string;
  is_automatic_forward?: boolean;
  new_chat_members?: AsbTelegramUser[];
  left_chat_member?: AsbTelegramUser;
  new_chat_title?: string;
  new_chat_photo?: unknown;
  delete_chat_photo?: boolean;
  group_chat_created?: boolean;
  supergroup_chat_created?: boolean;
  channel_chat_created?: boolean;
  migrate_to_chat_id?: number;
  migrate_from_chat_id?: number;
  pinned_message?: AsbTelegramMessage;
  photo?: unknown;
  document?: unknown;
  video?: unknown;
  animation?: unknown;
  sticker?: unknown;
  audio?: unknown;
  voice?: unknown;
  video_note?: unknown;
  contact?: unknown;
  location?: unknown;
  venue?: unknown;
  poll?: unknown;
}

export interface AsbTelegramCallbackQuery {
  id?: string;
  from?: AsbTelegramUser;
  message?: AsbTelegramMessage;
  data?: string;
}

export interface AsbChatMemberUpdated {
  chat?: AsbTelegramChat;
  user?: AsbTelegramUser;
  old_chat_member?: { status?: string; user?: AsbTelegramUser };
  new_chat_member?: { status?: string; is_member?: boolean; user?: AsbTelegramUser };
}

export interface AsbTelegramMessageRef {
  message_id: number;
}

export interface AsbChatMemberInfo {
  status?: string;
  custom_title?: string;
}

export interface AsbChatFullInfo extends AsbTelegramChat {
  permissions?: Record<string, boolean | undefined>;
  bio?: string;
}

export interface AsbWebhookInfo {
  url?: string;
  pending_update_count?: number;
  last_error_date?: number;
  last_error_message?: string;
  allowed_updates?: string[];
}

export interface AsbTelegramApi {
  sendMessage(chatId: AsbChatId, text: string, options?: Record<string, unknown>): Promise<AsbTelegramMessageRef>;
  sendPhoto(chatId: AsbChatId, photo: string, options?: Record<string, unknown>): Promise<AsbTelegramMessageRef>;
  deleteMessage(chatId: AsbChatId, messageId: number): Promise<unknown>;
  restrictChatMember(
    chatId: AsbChatId,
    userId: number,
    permissions: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<unknown>;
  banChatMember(chatId: AsbChatId, userId: number, options?: Record<string, unknown>): Promise<unknown>;
  unbanChatMember(chatId: AsbChatId, userId: number, options?: Record<string, unknown>): Promise<unknown>;
  banChatSenderChat(chatId: AsbChatId, senderChatId: number): Promise<unknown>;
  pinChatMessage(chatId: AsbChatId, messageId: number, options?: Record<string, unknown>): Promise<unknown>;
  unpinChatMessage(chatId: AsbChatId, messageId?: number): Promise<unknown>;
  getChat(chatId: AsbChatId): Promise<AsbChatFullInfo>;
  getChatMember(chatId: AsbChatId, userId: number): Promise<AsbChatMemberInfo>;
  setWebhook(url: string, options?: Record<string, unknown>): Promise<unknown>;
  deleteWebhook(options?: Record<string, unknown>): Promise<unknown>;
  getWebhookInfo(): Promise<AsbWebhookInfo>;
  setMyCommands(commands: { command: string; description: string }[], options?: Record<string, unknown>): Promise<unknown>;
  getMe(): Promise<{ id?: number; username?: string }>;
}

export interface AsbBotContext {
  chat?: AsbTelegramChat;
  from?: AsbTelegramUser;
  msg?: AsbTelegramMessage;
  message?: AsbTelegramMessage;
  editedMessage?: AsbTelegramMessage;
  match?: string;
  api: AsbTelegramApi;
  me?: { id?: number; username?: string };
  reply(text: string, extra?: Record<string, unknown>): Promise<unknown>;
  answerCallbackQuery(
    textOrOptions?: string | { text?: string; show_alert?: boolean; [key: string]: unknown },
    extra?: Record<string, unknown>
  ): Promise<unknown>;
  callbackQuery?: AsbTelegramCallbackQuery;
  chatMember?: AsbChatMemberUpdated;
  myChatMember?: AsbChatMemberUpdated;
  chatJoinRequest?: { user?: AsbTelegramUser; chat?: AsbTelegramChat };
}

/** Контекст текстового сообщения/команды в группе: chat/from/msg гарантированы. */
export interface AsbMessageContext extends AsbBotContext {
  chat: AsbTelegramChat;
  from: AsbTelegramUser;
  msg: AsbTelegramMessage;
}

// ---------- Ads ----------

export type AsbScheduleType = import('../lib/ads/schema.ts').AdScheduleType;
export type AsbAdSchedule = import('../lib/ads/schema.ts').AdSchedule;
export type AsbAdFields = import('../lib/ads/schema.ts').AdFields;
export type AsbAd = import('../lib/ads/schema.ts').Ad;

export interface AsbAdSendResult {
  ok: boolean;
  messageId?: number;
  error?: string;
  finishedAt?: number;
}

export interface AsbCronHeartbeat {
  at: number;
  ok: boolean;
  sent: number;
  failed: number;
  skipped: number;
  recovered: number;
  recoveredTotal: number;
  skippedTotal: number;
  consecutiveSkipped: number;
  alert: string;
  deleted: number;
  locked: boolean;
  error: string;
  runs: number;
  legacyAuth?: boolean;
}

// ---------- Chat data ----------

export interface AsbChatInfo {
  id: number;
  title: string;
  username: string;
  type: string;
  active: boolean;
  addedAt: number;
  updatedAt: number;
  accessUnknown?: boolean;
}

export interface AsbDailyStats {
  messages: number;
  spam: number;
  warns: number;
  punishments: number;
}

export interface AsbChatStats {
  messages: number;
  spam: number;
  warns: number;
  punishments: number;
  captchaPass: number;
  captchaFail: number;
  daily: Record<string, AsbDailyStats>;
}

export type AsbStatField = 'messages' | 'spam' | 'warns' | 'punishments' | 'captchaPass' | 'captchaFail';

export interface AsbLogEntry {
  t: number;
  type: string;
  userId?: number;
  userName?: string;
  reason?: string;
  filter?: string;
  snippet?: string;
  count?: number;
  max?: number;
  minutes?: number;
  by?: string;
  error?: string;
}

export type AsbLogEntryInput = Omit<AsbLogEntry, 't'> & { t?: number };

export interface AsbWarn {
  reason: string;
  at: number;
  by?: string;
}

// ---------- Moderation ----------

export interface AsbViolation {
  filter: string;
  reason?: string;
  action?: AsbFilterAction;
  muteMinutes?: number;
}

export interface AsbResolvedViolationAction {
  action: AsbFilterAction;
  minutes: number;
}

export interface AsbWarnResult {
  count: number;
  max: number;
  punished: boolean;
  punishment?: AsbWarnAction;
  muteMinutes?: number;
  error?: string;
}

export interface AsbPunishResult {
  ok: boolean;
  error?: string;
}

export interface AsbTrustRecord {
  count: number;
  trusted: boolean;
  bioChecked: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AsbCaptchaRecord {
  exp: number;
  mode?: string;
  opts?: string[];
  ans?: number;
  name?: string;
  createdAt?: number;
  messageId?: number;
  attempts?: number;
  retryAfter?: number;
  restoreOnly?: boolean;
  [key: string]: unknown;
}

// ---------- Runtime config / auth ----------

export interface AsbConfigSources {
  botToken: 'panel' | 'env' | 'none';
  webhookSecret: 'panel' | 'env' | 'none';
  setupSecret: 'panel' | 'env' | 'webhook' | 'none';
  adminIds: 'panel' | 'env' | 'none';
  appUrl: 'panel' | 'env' | 'none';
  adminPassword: 'panel' | 'env' | 'none';
  casApiKey: 'panel' | 'env' | 'none';
}

export interface AsbRuntimeConfig {
  botToken: string;
  webhookSecret: string;
  setupSecret: string;
  appUrl: string;
  adminIds: number[];
  botId: number;
  botUsername: string;
  casApiKey: string;
  adminPasswordHash: string;
  adminPasswordSet: boolean;
  envAdminPassword: string;
  envAdminPasswordSet: boolean;
  authVersion: number;
  sources: AsbConfigSources;
  panel: {
    botTokenSet: boolean;
    webhookSecretSet: boolean;
    setupSecretSet: boolean;
    adminIdsConfigured: boolean;
    appUrl: string;
    casApiKeySet: boolean;
  };
  secretsUnreadable: boolean;
  hasConfigDoc: boolean;
  updatedAt: number;
  updatedBy: string;
  detectedAppUrl: string;
  storageConfigured: boolean;
}

export type AsbConfigDoc = import('../lib/runtime-config/schema.ts').ConfigDoc;

export interface AsbSession {
  uid: number;
  name: string;
  via: string;
  av: number;
  sid: string;
  exp: number;
  global?: boolean;
}

export interface AsbPublicUser {
  id: number;
  name: string;
  global: boolean;
  via: string;
}

export interface AsbStoredSendResult {
  ok: boolean;
  messageId: number;
  error: string;
  finishedAt: number;
}

export interface AsbManualSendResult {
  ok: boolean;
  busy?: boolean;
  pending?: boolean;
  code?: string;
  ad?: AsbAd;
  error?: string;
  recovered?: boolean;
}

export interface AsbProcessAdInput {
  api: AsbTelegramApi;
  chatIdStr: string;
  chatId: number;
  ad: AsbAd;
  ads: AsbAd[];
  now: number;
  saveAdsFn: (chatId: AsbChatId, ads: AsbAd[]) => Promise<unknown>;
  refreshLock?: () => Promise<unknown>;
  resultKeys: { adId: string; key: string }[];
}

export interface AsbChatAdsResult {
  sent: number;
  failed: number;
  skipped: number;
  recovered: number;
}

export interface AsbDueAdsResult {
  ok: boolean;
  locked?: boolean;
  sent: number;
  failed: number;
  skipped: number;
  recovered: number;
  deleted?: number;
  chats?: number;
}

export interface AsbPublicSystemInfo {
  bot: { botTokenSet: boolean; source: string; panelSet: boolean; botUsername: string; botId: number };
  webhookSecret: { set: boolean; source: string; panelSet: boolean };
  setupSecret: { set: boolean; source: string; panelSet: boolean };
  cas: { keySet: boolean; source: string; panelSet: boolean };
  adminIds: number[];
  adminIdsSource: string;
  appUrl: string;
  appUrlSource: string;
  appUrlPanel: string;
  detectedAppUrl: string;
  password: { panelSet: boolean; envSet: boolean; source: string };
  authVersion: number;
  storage: { configured: boolean; type: string };
  secretsUnreadable: boolean;
  updatedAt: number;
  updatedBy: string;
  configDoc: boolean;
}

export interface AsbCreateCaptchaResult {
  ok: boolean;
  skipped?: string;
  error?: string;
  existing?: boolean;
  messageId?: number;
}

export interface AsbCaptchaCallbackResult {
  answer?: string;
  alert?: boolean;
  error?: string;
  expired?: boolean;
  passed?: boolean;
  rec?: AsbCaptchaRecord;
}

export type AsbProcessExpiredFn = (input: {
  api: AsbTelegramApi;
  chatId: AsbChatId;
  chatTitle: string;
  settings: AsbSettings;
}) => Promise<number>;

export interface AsbCallbackContext extends AsbBotContext {
  callbackQuery: AsbTelegramCallbackQuery;
}

export interface AsbChatMemberContext extends AsbBotContext {
  chatMember: AsbChatMemberUpdated;
}

export interface AsbMyChatMemberContext extends AsbBotContext {
  myChatMember: AsbChatMemberUpdated;
}

/** Минимальный контракт grammY Bot, который используют регистраторы команд и событий. */
export interface AsbBotRegistrar {
  command(name: string, handler: (ctx: AsbMessageContext) => unknown): unknown;
  on(event: 'my_chat_member', handler: (ctx: AsbMyChatMemberContext) => unknown): unknown;
  on(event: 'chat_member', handler: (ctx: AsbChatMemberContext) => unknown): unknown;
  on(event: 'message' | 'edited_message', handler: (ctx: AsbMessageContext) => unknown): unknown;
  callbackQuery(trigger: RegExp | string, handler: (ctx: AsbCallbackContext) => unknown): unknown;
}

export interface AsbAdDeletionEntry {
  chatId: number;
  messageId: number;
  deleteAt: number;
}
