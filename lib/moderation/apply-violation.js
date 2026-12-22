import { bumpStats } from '../chatdata.js';
import { tg, sendNotice } from '../telegram.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { FILTER_LABELS } from '../labels.js';
import { executePunishment } from './punishments.js';
import { warnUser, buildWarnNotice } from './warnings.js';
import { logEvent } from './event-log.js';

export async function applyViolation({ api, chatId, chat, settings, message, user, violation }) {
  const userId = user.id;
  const userName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || `ID ${userId}`;
  const chatTitle = chat?.title || '';
  const reason = violation.reason;
  const filter = violation.filter;
  const filterLabel = FILTER_LABELS[filter] || filter;
  const filterActions = {
    links: settings.links,
    stopWords: settings.stopWords,
    caps: settings.caps,
    emoji: settings.emoji,
    forwards: settings.forwards,
    flood: settings.flood,
    duplicates: settings.duplicates,
    spamDb: settings.spamDb,
    sandbox: settings.sandbox,
  };
  const section = filterActions[filter] || {
    action: violation.action,
    muteMinutes: violation.muteMinutes,
  };
  let action = section.action;
  let minutes = section.muteMinutes || 60;
  let warnResult = null;
  let error = '';

  if (settings.deleteSpam && message?.message_id) {
    const del = await tg(api.deleteMessage(chatId, message.message_id));
    if (!del.ok) {
      error = del.error;
      console.warn('[moderation] deleteMessage:', del.error);
    }
  }

  await bumpStats(chatId, { spam: 1 });

  let notice = '';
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
    });
    logType = warnResult.punished ? 'warn_max' : 'warn';
    notice = buildWarnNotice(user, reason, warnResult);
    if (warnResult.error) error = warnResult.error;
  } else if (action === 'mute' || action === 'kick' || action === 'ban') {
    const res = await executePunishment(api, chatId, userId, action, minutes);
    if (res.ok) {
      await bumpStats(chatId, { punishments: 1 });
      if (action === 'mute') {
        notice = `🔇 ${mention(user)} переведён(а) в мут на ${formatDuration(
          minutes * 60000
        )}.\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      } else if (action === 'kick') {
        notice = `👟 ${mention(user)} исключён(а) из чата.\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      } else {
        notice = `🚫 ${mention(user)} забанен(а).\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      }
    } else {
      error = res.error;
    }
  } else {
    action = 'delete';
    logType = 'delete';
  }

  // Для "удалять + мут" в настройках ссылок/стоп-слов у сработавшего фильтра
  // может быть своя длительность мута; для капса/эмодзи/пересылок — 60 минут по умолчанию.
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
      by: 'Автомодерация',
      ...(warnResult ? { count: warnResult.count, max: warnResult.max } : {}),
      ...(action === 'mute' ? { minutes } : {}),
      ...(warnResult?.punished && warnResult.punishment === 'mute' ? { minutes: warnResult.muteMinutes } : {}),
      ...(error ? { error } : {}),
    },
  });

  if (notice && !settings.silentMode) {
    try {
      await sendNotice(api, chatId, notice, settings);
    } catch (e) {
      console.warn('[moderation] notice failed:', e?.message || e);
    }
  }

  return {
    filter: filterLabel,
    action: warnResult?.punished ? `warn(${warnResult.punishment})` : action,
    reason,
    warnResult,
    error,
  };
}
