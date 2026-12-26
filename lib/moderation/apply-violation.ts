import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramChat, AsbTelegramMessage, AsbTelegramUser, AsbViolation, AsbWarnResult } from '@/types/domain.ts';
import { bumpStats } from '../chatdata.ts';
import { tg, sendNotice } from '../telegram.ts';
import { fullName } from '../format.ts';
import { filterLabel } from '../labels.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';
import { executePunishment } from './punishments.ts';
import { warnUser, buildWarnNotice } from './warnings.ts';
import { logEvent } from './event-log.ts';
import { resolveViolationAction, buildPunishmentNotice } from './violation-notice.ts';
import { logger } from '../logger.ts';
import { scheduleBotMessageCleanup } from '../bot-cleanup.ts';

export interface ApplyViolationInput {
  api: AsbTelegramApi;
  chatId: AsbChatId;
  chat: AsbTelegramChat | null | undefined;
  settings: AsbSettings;
  message: AsbTelegramMessage | null | undefined;
  user: AsbTelegramUser;
  violation: AsbViolation;
}

export interface ApplyViolationResult {
  filter: string;
  action: string;
  reason: string;
  warnResult: AsbWarnResult | null;
  error: string;
}

export async function applyViolation({
  api,
  chatId,
  chat,
  settings,
  message,
  user,
  violation,
}: ApplyViolationInput): Promise<ApplyViolationResult> {
  const userId = user.id;
  const locale = settingsLocale(settings);
  const userName = fullName(user, locale);
  const chatTitle = chat?.title || '';
  const reason = violation.reason || '';
  const filter = violation.filter;
  const filterText = filterLabel(filter, locale);
  const resolved = resolveViolationAction(settings, violation);
  let action = resolved.action;
  const minutes = resolved.minutes;
  let warnResult: AsbWarnResult | null = null;
  let error = '';

  if (settings.deleteSpam && message?.message_id) {
    const del = await tg(() => api.deleteMessage(chatId, message.message_id));
    if (!del.ok) {
      error = del.error;
      logger.warn('[moderation] deleteMessage:', del.error);
    }
  }

  await bumpStats(chatId, { spam: 1 });

  let notice = '';
  let logType: string = action;

  if (action === 'warn') {
    warnResult = await warnUser({
      api,
      chatId,
      settings,
      user,
      reason,
      by: 'bot',
      filter,
      locale,
    });
    logType = warnResult.punished ? 'warn_max' : 'warn';
    notice = buildWarnNotice(user, reason, warnResult, locale);
    if (warnResult.error) error = warnResult.error;
  } else if (action === 'mute' || action === 'kick' || action === 'ban') {
    const res = await executePunishment(api, chatId, userId, action, minutes);
    if (res.ok) {
      await bumpStats(chatId, { punishments: 1 });
      notice = buildPunishmentNotice({ action, user, reason, minutes, locale });
    } else {
      error = res.error || '';
    }
  } else {
    action = 'delete';
    logType = 'delete';
  }

  await logEvent({
    api,
    chatId,
    chatTitle,
    settings,
    entry: {
      type: logType,
      userId,
      userName,
      reason,
      filter,
      by: t(locale, 'mod.by.auto'),
      ...(warnResult ? { count: warnResult.count, max: warnResult.max } : {}),
      ...(action === 'mute' ? { minutes } : {}),
      ...(warnResult?.punished && warnResult.punishment === 'mute' ? { minutes: warnResult.muteMinutes } : {}),
      ...(error ? { error } : {}),
    },
  });

  if (notice) {
    try {
      const sent = await sendNotice(api, chatId, notice, settings);
      if (sent?.message_id) {
        await scheduleBotMessageCleanup({ chatId, messageId: sent.message_id, settings, source: 'general' });
      }
    } catch (err) {
      const e = err as { message?: string } | null | undefined;
      logger.warn('[moderation] notice failed:', e?.message || err);
    }
  }

  return {
    filter: filterText,
    action: warnResult?.punished ? `warn(${warnResult.punishment})` : action,
    reason,
    warnResult,
    error,
  };
}
