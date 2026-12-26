export const LANGUAGES = ['en', 'ru', 'es'] as const;
export const FILTER_ACTIONS = ['delete', 'warn', 'mute', 'kick', 'ban'] as const;
export const WARN_ACTIONS = ['mute', 'kick', 'ban'] as const;
export const CAPTCHA_MODES = ['button', 'emoji'] as const;
export const CAPTCHA_FAIL_ACTIONS = ['kick', 'ban', 'none'] as const;
export const SPAMDB_ACTIONS = ['ban', 'kick'] as const;
export const BOT_CLEANUP_SCOPES = ['join', 'all'] as const;

export type Locale = (typeof LANGUAGES)[number];
export type FilterAction = (typeof FILTER_ACTIONS)[number];
export type WarnAction = (typeof WARN_ACTIONS)[number];
export type CaptchaMode = (typeof CAPTCHA_MODES)[number];
export type CaptchaFailAction = (typeof CAPTCHA_FAIL_ACTIONS)[number];
export type SpamDbAction = (typeof SPAMDB_ACTIONS)[number];
export type BotCleanupScope = (typeof BOT_CLEANUP_SCOPES)[number];
