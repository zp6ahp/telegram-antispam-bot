import { escapeHtml, mention, truncate, formatDuration } from '../format.js';

/** Определяет действие и длительность мута для сработавшего фильтра. */
export function resolveViolationAction(settings, violation) {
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
  const section = filterActions[violation.filter] || {
    action: violation.action,
    muteMinutes: violation.muteMinutes,
  };
  return {
    action: section.action,
    minutes: section.muteMinutes || 60,
  };
}

/** Строит публичное уведомление о применённом наказании (mute/kick/ban). */
export function buildPunishmentNotice({ action, user, reason, minutes }) {
  const why = escapeHtml(truncate(reason, 300));
  if (action === 'mute') {
    return `🔇 ${mention(user)} переведён(а) в мут на ${formatDuration(
      minutes * 60000
    )}.\nПричина: ${why}`;
  }
  if (action === 'kick') {
    return `👟 ${mention(user)} исключён(а) из чата.\nПричина: ${why}`;
  }
  if (action === 'ban') {
    return `🚫 ${mention(user)} забанен(а).\nПричина: ${why}`;
  }
  return '';
}
