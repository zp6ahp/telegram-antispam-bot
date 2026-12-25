// @ts-check
import { getWarns, saveWarns, bumpStats } from '../chatdata.ts';
import { withLock } from '../store.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { executePunishment } from './punishments.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Выдаёт пользователю предупреждение. Если достигнут лимит — выполняет наказание
 * и очищает список предупреждений.
 * @param {{ api: AsbTelegramApi, chatId: any, settings: AsbSettings, user: AsbTelegramUser, reason?: string, by?: string, filter?: string|null, locale?: string }} input
 * @returns {Promise<AsbWarnResult>}
 */
export async function warnUser({ api, chatId, settings, user, reason, by = 'bot', filter = null, locale = DEFAULT_LOCALE }) {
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

/** @param {AsbTelegramUser | null | undefined} user @param {string | null | undefined} reason @param {AsbWarnResult} w @param {string} [locale] @returns {string} */
export function buildWarnNotice(user, reason, w, locale = DEFAULT_LOCALE) {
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
