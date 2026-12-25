// @ts-check
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Определяет действие и длительность мута для сработавшего фильтра.
 * @param {AsbSettings} settings
 * @param {AsbViolation} violation
 * @returns {AsbResolvedViolationAction}
 */
export function resolveViolationAction(settings, violation) {
  /** @type {Record<string, AsbSettingsSection>} */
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
  const section = /** @type {AsbSettingsSection | { action?: AsbFilterAction, muteMinutes?: number }} */ (filterActions[violation.filter] || {
    action: violation.action,
    muteMinutes: violation.muteMinutes,
  });
  return {
    action: /** @type {AsbFilterAction} */ (section.action || 'delete'),
    minutes: ('muteMinutes' in section ? section.muteMinutes : undefined) || 60,
  };
}

/**
 * Строит публичное уведомление о применённом наказании (mute/kick/ban).
 * @param {{ action: string, user: AsbTelegramUser | null | undefined, reason: string, minutes: number, locale?: string }} input
 * @returns {string}
 */
export function buildPunishmentNotice({ action, user, reason, minutes, locale = DEFAULT_LOCALE }) {
  const why = escapeHtml(truncate(reason, 300));
  const who = mention(user, locale);
  if (action === 'mute') {
    return t(locale, 'mod.notice.mute', {
      who,
      duration: formatDuration(minutes * 60000, locale),
      reason: why,
    });
  }
  if (action === 'kick') {
    return t(locale, 'mod.notice.kick', { who, reason: why });
  }
  if (action === 'ban') {
    return t(locale, 'mod.notice.ban', { who, reason: why });
  }
  return '';
}
