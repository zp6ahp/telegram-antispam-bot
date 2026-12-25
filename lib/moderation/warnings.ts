import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramUser, AsbWarnResult } from '@/types/domain.ts';
// @ts-check
import { getWarns, saveWarns, bumpStats } from '../chatdata.ts';
import { withLock } from '../store.ts';
import { escapeHtml, mention, truncate, formatDuration } from '../format.ts';
import { executePunishment } from './punishments.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

/**
 * Выдаёт пользователю предупреждение. Если достигнут лимит — выполняет наказание
 * и очищает список предупреждений.
 */
export async function warnUser({
  api,
  chatId,
  settings,
  user,
  reason,
  by = 'bot',
  filter = null,
  locale = DEFAULT_LOCALE as string,
}: {
  api: AsbTelegramApi;
  chatId: AsbChatId;
  settings: AsbSettings;
  user: AsbTelegramUser;
  reason?: string;
  by?: string;
  filter?: string | null;
  locale?: string;
}): Promise<AsbWarnResult> {
  return withLock(`lock:warns:${String(chatId)}:${String(user.id)}`, async () => {
    const max = settings.warnings.max;
    const expires = settings.warnings.expireDays;
    const warns = await getWarns(chatId, user.id, expires);
    warns.push({ reason: truncate(reason || t(locale, 'mod.warn.defaultReason'), 300), at: Date.now(), by });

    await bumpStats(chatId, { warns: 1 });

    if (warns.length >= max) {
      const punishment = settings.warnings.action;
      const minutes = settings.warnings.muteMinutes;
      const res = await executePunishment(api, chatId, user.id, punishment, minutes);
      if (res.ok) {
        // Сбрасываем предупреждения только после успешного наказания.
        await saveWarns(chatId, user.id, [], expires);
        await bumpStats(chatId, { punishments: 1 });
      } else {
        // Наказание не применилось — сохраняем предупреждения (не длиннее лимита),
        // чтобы не потерять достигнутый лимит и повторить наказание позже.
        await saveWarns(chatId, user.id, warns.slice(-max), expires);
      }
      return {
        count: Math.min(warns.length, max),
        max,
        punished: true,
        punishment,
        muteMinutes: minutes,
        error: res.ok ? '' : res.error,
      };
    }

    await saveWarns(chatId, user.id, warns, expires);
    return { count: warns.length, max, punished: false };
  });
}

export function buildWarnNotice(
  user: AsbTelegramUser | null | undefined,
  reason: string | null | undefined,
  w: AsbWarnResult,
  locale: string = DEFAULT_LOCALE
): string {
  const who = mention(user, locale);
  const why = escapeHtml(truncate(reason || t(locale, 'mod.warn.defaultReason'), 300));
  if (!w.punished) {
    return t(locale, 'mod.warn.notice', { who, count: w.count, max: w.max, reason: why });
  }
  if (w.error) {
    return t(locale, 'mod.warn.limitFailed', { who, count: w.count, max: w.max, reason: why });
  }
  if (w.punishment === 'mute') {
    return t(locale, 'mod.warn.mute', {
      who,
      count: w.count,
      duration: formatDuration((w.muteMinutes || 0) * 60000, locale),
      reason: why,
    });
  }
  if (w.punishment === 'kick') {
    return t(locale, 'mod.warn.kick', { who, count: w.count, reason: why });
  }
  return t(locale, 'mod.warn.ban', { who, count: w.count, reason: why });
}
