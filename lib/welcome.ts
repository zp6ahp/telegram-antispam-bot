import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramChat, AsbTelegramUser } from '@/types/domain.ts';
import { getConfig } from './runtime-config.ts';
import { tg } from './telegram.ts';
import { escapeHtml, mention } from './format.ts';
import { settingsLocale } from './bot/helpers/locale.ts';
import { t } from './i18n/index.ts';
import { logger } from './logger.ts';
import { scheduleBotMessageCleanup } from './bot-cleanup.ts';

/** Отправляет приветствие нового участника. */
export async function sendWelcome({
  api,
  chat,
  chatId,
  user,
  settings,
  replyTo,
}: {
  api: AsbTelegramApi;
  chat: AsbTelegramChat | null | undefined;
  chatId: AsbChatId;
  user: AsbTelegramUser;
  settings: AsbSettings;
  replyTo?: number;
}): Promise<unknown> {
  if (!settings.welcome?.enabled) return null;
  const template = String(settings.welcome.text || '');
  if (!template.trim()) return null;

  const locale = settingsLocale(settings);
  const { appUrl } = await getConfig();
  const rulesUrl = `${appUrl}/rules/${chatId}`;
  const rulesText = settings.rules?.text || '';

  // Одна подстановка за проход: значения, вставленные в {name}/{chat}, не должны
  // повторно интерпретироваться как другие плейсхолдеры.
  const replacements: Record<string, string> = {
    '{name}': mention(user, locale),
    '{chat}': escapeHtml(chat?.title || t(locale, 'common.placeholderChat')),
    '{rules_url}': rulesUrl,
    '{rules}': escapeHtml(rulesText),
  };
  const text = template.replace(/\{(?:name|chat|rules_url|rules)\}/g, (token) => replacements[token] ?? token);

  const options: {
    parse_mode: string;
    link_preview_options: { is_disabled: boolean };
    reply_parameters?: { message_id: number; allow_sending_without_reply: boolean };
    reply_markup?: { inline_keyboard: { text: string; url: string }[][] };
  } = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }
  if (appUrl) {
    options.reply_markup = {
      inline_keyboard: [[{ text: t(locale, 'bot.welcome.rulesButton'), url: rulesUrl }]],
    };
  }

  const res = await tg(() => api.sendMessage(chatId, text, options));
  if (!res.ok) {
    logger.warn('[welcome]', chatId, res.error);
    return null;
  }
  if (res.result?.message_id) {
    await scheduleBotMessageCleanup({
      chatId,
      messageId: res.result.message_id,
      settings,
      source: 'join',
    });
  }
  return res.result;
}
