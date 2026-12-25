// Доменные типы AntiSpam Bot. Глобальные (не модуль), доступны во всех JS-файлах
// с checkJs без import-typedef в каждом модуле.

type AsbLocale = 'en' | 'ru' | 'es';

// ---------- Settings ----------

type AsbFilterAction = 'delete' | 'warn' | 'mute' | 'kick' | 'ban';
type AsbWarnAction = 'mute' | 'kick' | 'ban';
type AsbCaptchaMode = 'button' | 'emoji';
type AsbCaptchaFailAction = 'kick' | 'ban' | 'none';
type AsbSpamDbAction = 'ban' | 'kick';

interface AsbFilterSettings {
  enabled: boolean;
  action: AsbFilterAction;
  muteMinutes: number;
}

interface AsbLinksSettings extends AsbFilterSettings {
  allowDomains: string[];
  blockUsernames: boolean;
  blockInvites: boolean;
  allowEmails: boolean;
}

interface AsbStopWordsSettings extends AsbFilterSettings {
  matchSubstring: boolean;
  useRegex: boolean;
  words: string[];
}

interface AsbFloodSettings extends AsbFilterSettings {
  count: number;
  windowSec: number;
}

interface AsbDuplicatesSettings extends AsbFilterSettings {
  count: number;
  windowSec: number;
}

interface AsbCapsSettings {
  enabled: boolean;
  percent: number;
  minLength: number;
  action: AsbFilterAction;
}

interface AsbEmojiSettings {
  enabled: boolean;
  maxCount: number;
  action: AsbFilterAction;
}

interface AsbForwardsSettings {
  enabled: boolean;
  action: AsbFilterAction;
  blockChannelSenders: boolean;
}

interface AsbSpamDbSettings {
  enabled: boolean;
  cas: boolean;
  lols: boolean;
  onJoin: boolean;
  inSandbox: boolean;
  action: AsbSpamDbAction;
  cacheMinutes: number;
}

interface AsbSandboxSettings {
  enabled: boolean;
  messagesToTrust: number;
  maxMessageLength: number;
  blockTelegramLinks: boolean;
  blockLinksMentions: boolean;
  blockForwards: boolean;
  blockMedia: boolean;
  checkBio: boolean;
  action: AsbFilterAction;
}

interface AsbCaptchaSettings {
  enabled: boolean;
  mode: AsbCaptchaMode;
  timeoutSec: number;
  failAction: AsbCaptchaFailAction;
}

interface AsbWelcomeSettings {
  enabled: boolean;
  text: string;
}

interface AsbWarningsSettings {
  max: number;
  action: AsbWarnAction;
  muteMinutes: number;
  expireDays: number;
}

interface AsbRulesSettings {
  text: string;
}

interface AsbSettings {
  language: string;
  enabled: boolean;
  exemptAdmins: boolean;
  deleteSpam: boolean;
  silentMode: boolean;
  logChannelId: string;
  trustedUsers: string[];
  links: AsbLinksSettings;
  stopWords: AsbStopWordsSettings;
  flood: AsbFloodSettings;
  duplicates: AsbDuplicatesSettings;
  caps: AsbCapsSettings;
  emoji: AsbEmojiSettings;
  forwards: AsbForwardsSettings;
  spamDb: AsbSpamDbSettings;
  sandbox: AsbSandboxSettings;
  captcha: AsbCaptchaSettings;
  welcome: AsbWelcomeSettings;
  warnings: AsbWarningsSettings;
  rules: AsbRulesSettings;
}

type AsbSettingsSection =
  | AsbLinksSettings
  | AsbStopWordsSettings
  | AsbFloodSettings
  | AsbDuplicatesSettings
  | AsbCapsSettings
  | AsbEmojiSettings
  | AsbForwardsSettings
  | AsbSpamDbSettings
  | AsbSandboxSettings;

// ---------- Telegram ----------

interface AsbTelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

interface AsbTelegramChat {
  id: number;
  type: string;
  title?: string;
  username?: string;
  permissions?: Record<string, boolean | undefined>;
}

interface AsbMessageEntity {
  type?: string;
  offset?: number;
  length?: number;
  url?: string;
  user?: AsbTelegramUser;
  [key: string]: any;
}

interface AsbTelegramMessage {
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
  forward_origin?: { type?: string; [key: string]: any };
  forward_from?: AsbTelegramUser;
  forward_from_chat?: AsbTelegramChat;
  forward_sender_name?: string;
  is_automatic_forward?: boolean;
  [key: string]: any;
}

interface AsbTelegramCallbackQuery {
  id?: string;
  from?: AsbTelegramUser;
  message?: AsbTelegramMessage;
  data?: string;
}

interface AsbChatMemberUpdated {
  chat?: AsbTelegramChat;
  user?: AsbTelegramUser;
  old_chat_member?: any;
  new_chat_member?: any;
}

interface AsbTelegramApi {
  sendMessage(chatId: any, text: string, options?: Record<string, any>): Promise<any>;
  sendPhoto(chatId: any, photo: string, options?: Record<string, any>): Promise<any>;
  deleteMessage(chatId: any, messageId: number): Promise<any>;
  restrictChatMember(chatId: any, userId: any, permissions: Record<string, any>, options?: Record<string, any>): Promise<any>;
  banChatMember(chatId: any, userId: any, options?: Record<string, any>): Promise<any>;
  unbanChatMember(chatId: any, userId: any, options?: Record<string, any>): Promise<any>;
  banChatSenderChat(chatId: any, senderChatId: any): Promise<any>;
  pinChatMessage(chatId: any, messageId: number, options?: Record<string, any>): Promise<any>;
  unpinChatMessage(chatId: any, messageId?: number): Promise<any>;
  getChat(chatId: any): Promise<any>;
  getChatMember(chatId: any, userId: any): Promise<any>;
  setWebhook(url: string, options?: Record<string, any>): Promise<any>;
  deleteWebhook(options?: Record<string, any>): Promise<any>;
  getWebhookInfo(): Promise<any>;
  setMyCommands(commands: any[], options?: Record<string, any>): Promise<any>;
  getMe(): Promise<any>;
}

interface AsbBotContext {
  chat?: AsbTelegramChat;
  from?: AsbTelegramUser;
  msg?: AsbTelegramMessage;
  message?: AsbTelegramMessage;
  editedMessage?: AsbTelegramMessage;
  match?: string;
  api: AsbTelegramApi;
  me?: { id?: number; username?: string };
  reply(text: string, extra?: Record<string, any>): Promise<unknown>;
  answerCallbackQuery(textOrOptions?: string | { text?: string; show_alert?: boolean; [key: string]: any }, extra?: Record<string, any>): Promise<unknown>;
  callbackQuery?: AsbTelegramCallbackQuery;
  chatMember?: AsbChatMemberUpdated;
  myChatMember?: AsbChatMemberUpdated;
  chatJoinRequest?: { user?: AsbTelegramUser; chat?: AsbTelegramChat };
}

/** Контекст текстового сообщения/команды в группе: chat/from/msg гарантированы. */
interface AsbMessageContext extends AsbBotContext {
  chat: AsbTelegramChat;
  from: AsbTelegramUser;
  msg: AsbTelegramMessage;
}

// ---------- Ads ----------

type AsbScheduleType = 'once' | 'daily' | 'weekly' | 'interval';

interface AsbAdSchedule {
  type: AsbScheduleType;
  time: string;
  days: number[];
  intervalHours: number;
  timezone: string;
  runAt: number;
}

interface AsbAdFields {
  name: string;
  text: string;
  photoUrl: string;
  buttonText: string;
  buttonUrl: string;
  pin: boolean;
  disableNotification: boolean;
  deleteAfterMinutes: number;
  enabled: boolean;
  schedule: AsbAdSchedule;
}

interface AsbAd extends AsbAdFields {
  id: string;
  chatId: number;
  nextRunAt: number;
  sentCount: number;
  lastRunAt: number;
  lastError: string;
  createdAt: number;
  updatedAt: number;
  lastMessageId?: number;
  retryCount?: number;
  inFlight?: { runAt?: number; idempotencyKey?: string; startedAt?: number } | null;
  manualInFlight?: { idempotencyKey?: string; startedAt?: number } | null;
}

interface AsbAdSendResult {
  ok: boolean;
  messageId?: any;
  error?: string;
  finishedAt?: number;
}

interface AsbCronHeartbeat {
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
}

// ---------- Chat data ----------

interface AsbChatInfo {
  id: number;
  title: string;
  username: string;
  type: string;
  active: boolean;
  addedAt: number;
  updatedAt: number;
  accessUnknown?: boolean;
}

interface AsbDailyStats {
  messages: number;
  spam: number;
  warns: number;
  punishments: number;
}

interface AsbChatStats {
  messages: number;
  spam: number;
  warns: number;
  punishments: number;
  captchaPass: number;
  captchaFail: number;
  daily: Record<string, AsbDailyStats>;
}

type AsbStatField = 'messages' | 'spam' | 'warns' | 'punishments' | 'captchaPass' | 'captchaFail';

interface AsbLogEntry {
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

type AsbLogEntryInput = Omit<AsbLogEntry, 't'> & { t?: number };

interface AsbWarn {
  reason: string;
  at: number;
  by?: string;
}

// ---------- Moderation ----------

interface AsbViolation {
  filter: string;
  reason?: string;
  action?: AsbFilterAction;
  muteMinutes?: number;
}

interface AsbResolvedViolationAction {
  action: AsbFilterAction;
  minutes: number;
}

interface AsbWarnResult {
  count: number;
  max: number;
  punished: boolean;
  punishment?: AsbWarnAction;
  muteMinutes?: number;
  error?: string;
}

interface AsbPunishResult {
  ok: boolean;
  error?: string;
}

interface AsbTrustRecord {
  count: number;
  trusted: boolean;
  bioChecked: boolean;
  createdAt: number;
  updatedAt: number;
}

interface AsbCaptchaRecord {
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
}

// ---------- Runtime config / auth ----------

interface AsbConfigSources {
  botToken: 'panel' | 'env' | 'none';
  webhookSecret: 'panel' | 'env' | 'none';
  setupSecret: 'panel' | 'env' | 'webhook' | 'none';
  adminIds: 'panel' | 'env' | 'none';
  appUrl: 'panel' | 'env' | 'none';
  adminPassword: 'panel' | 'env' | 'none';
  casApiKey: 'panel' | 'env' | 'none';
}

interface AsbRuntimeConfig {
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

interface AsbConfigDoc {
  version: number;
  updatedAt: number;
  updatedBy: string;
  adminIds: number[];
  adminIdsConfigured: boolean;
  appUrl: string;
  botUsername: string;
  botId: number;
  authVersion: number;
  secrets: any;
}

interface AsbSession {
  uid: number;
  name: string;
  via: string;
  av: number;
  sid: string;
  exp: number;
  global?: boolean;
}

interface AsbPublicUser {
  id: number;
  name: string;
  global: boolean;
  via: string;
}


interface AsbStoredSendResult {
  ok: boolean;
  messageId: any;
  error: string;
  finishedAt: number;
}

interface AsbManualSendResult {
  ok: boolean;
  busy?: boolean;
  pending?: boolean;
  code?: string;
  ad?: AsbAd;
  error?: string;
  recovered?: boolean;
}

interface AsbProcessAdInput {
  api: AsbTelegramApi;
  chatIdStr: string;
  chatId: number;
  ad: AsbAd;
  ads: AsbAd[];
  now: number;
  saveAdsFn: (chatId: any, ads: AsbAd[]) => Promise<any>;
  refreshLock?: () => Promise<any>;
  resultKeys: { adId: string; key: string }[];
}

interface AsbChatAdsResult {
  sent: number;
  failed: number;
  skipped: number;
  recovered: number;
}

interface AsbDueAdsResult {
  ok: boolean;
  locked?: boolean;
  sent: number;
  failed: number;
  skipped: number;
  recovered: number;
  deleted?: number;
  chats?: number;
}

interface AsbPublicSystemInfo {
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


interface AsbCreateCaptchaResult {
  ok: boolean;
  skipped?: string;
  error?: string;
  existing?: boolean;
  messageId?: any;
}

interface AsbCaptchaCallbackResult {
  answer?: string;
  alert?: boolean;
  error?: string;
  expired?: boolean;
  passed?: boolean;
  rec?: AsbCaptchaRecord;
}

type AsbProcessExpiredFn = (input: {
  api: AsbTelegramApi;
  chatId: any;
  chatTitle: string;
  settings: AsbSettings;
}) => Promise<number>;


interface AsbCallbackContext extends AsbBotContext {
  callbackQuery: AsbTelegramCallbackQuery;
}

interface AsbChatMemberContext extends AsbBotContext {
  chatMember: AsbChatMemberUpdated;
}

interface AsbMyChatMemberContext extends AsbBotContext {
  myChatMember: AsbChatMemberUpdated;
}

/** Минимальный контракт grammY Bot, который используют регистраторы команд и событий. */
interface AsbBotRegistrar {
  command(name: string, handler: (ctx: AsbMessageContext) => unknown): unknown;
  on(event: 'my_chat_member', handler: (ctx: AsbMyChatMemberContext) => unknown): unknown;
  on(event: 'chat_member', handler: (ctx: AsbChatMemberContext) => unknown): unknown;
  on(event: 'message' | 'edited_message', handler: (ctx: AsbMessageContext) => unknown): unknown;
  callbackQuery(trigger: RegExp | string, handler: (ctx: AsbCallbackContext) => unknown): unknown;
}

interface AsbAdDeletionEntry {
  chatId: number;
  messageId: number;
  deleteAt: number;
}
