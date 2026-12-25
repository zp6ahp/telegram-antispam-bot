// @ts-check
import { bumpStats } from '../chatdata.ts';
import { tg, sendNotice } from '../telegram.js';
import { fullName } from '../format.js';
import { filterLabel } from '../labels.js';
import { settingsLocale } from '../bot/helpers/locale.js';
import { t } from '../i18n/index.js';
import { executePunishment } from './punishments.js';
import { warnUser, buildWarnNotice } from './warnings.js';
import { logEvent } from './event-log.js';
import { resolveViolationAction, buildPunishmentNotice } from './violation-notice.js';

/**
 * @param {{ api: AsbTelegramApi, chatId: any, chat: AsbTelegramChat | null | undefined, settings: AsbSettings, message: AsbTelegramMessage | null | undefined, user: AsbTelegramUser, violation: AsbViolation }} input
 * @returns {Promise<{ filter: string, action: string, reason: string, warnResult: AsbWarnResult | null, error: string }>}
 */
export async function applyViolation({ api, chatId, chat, settings, message, user, violation }) {
  const userId = user.id;
  const locale = settingsLocale(settings);
  const userName = fullName(user, locale);
  const chatTitle = chat?.title || '';
  const reason = violation.reason || '';
  const filter = violation.filter;
  const filterText = filterLabel(filter, locale);
  const resolved = resolveViolationAction(settings, violation);
  let action = resolved.action;
  let minutes = resolved.minutes;
  /** @type {AsbWarnResult | null} */
  let warnResult = null;
  let error = '';

  if (settings.deleteSpam && message?.message_id) {
    const del = await tg(() => api.deleteMessage(chatId, message.message_id));
    if (!del.ok) {
      error = del.error;
      console.warn('[moderation] deleteMessage:', del.error);
    }
  }

  await bumpStats(chatId, { spam: 1 });

  let notice = '';
  /** @type {string} */
  let logType = action;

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
      await sendNotice(api, chatId, notice, settings);
    } catch (err) {
      const e = /** @type {any} */ (err);
      console.warn('[moderation] notice failed:', e?.message || e);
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
