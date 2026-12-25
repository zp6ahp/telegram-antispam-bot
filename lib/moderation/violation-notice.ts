import type { AsbFilterAction, AsbResolvedViolationAction, AsbSettings, AsbSettingsSection, AsbTelegramUser, AsbViolation } from '@/types/domain.ts';
// @ts-check
import { escapeHtml, mention, truncate, formatDuration } from '../format.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

/** Определяет действие и длительность мута для сработавшего фильтра. */
export function resolveViolationAction(
  settings: AsbSettings,
  violation: AsbViolation
): AsbResolvedViolationAction {
  const filterActions: Record<string, AsbSettingsSection> = {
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
  const section = (filterActions[violation.filter] || {
    action: violation.action,
    muteMinutes: violation.muteMinutes,
  }) as AsbSettingsSection | { action?: AsbFilterAction; muteMinutes?: number };
  return {
    action: (section.action || 'delete') as AsbFilterAction,
    minutes: ('muteMinutes' in section ? section.muteMinutes : undefined) || 60,
  };
}

/** Строит публичное уведомление о применённом наказании (mute/kick/ban). */
export function buildPunishmentNotice({
  action,
  user,
  reason,
  minutes,
  locale = DEFAULT_LOCALE as string,
}: {
  action: string;
  user: AsbTelegramUser | null | undefined;
  reason: string;
  minutes: number;
  locale?: string;
}): string {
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
