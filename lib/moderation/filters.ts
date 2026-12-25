import type { AsbChatId, AsbSettings, AsbSettingsSection, AsbTelegramMessage, AsbViolation } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock, isLockTimeout } from '../store.ts';
import {
  analyzeLinks,
  analyzeStopWords,
  analyzeCaps,
  analyzeEmoji,
  isChannelForward,
  hashText,
} from './text-analysis.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';
import { logger } from '../logger.ts';

function makeViolation(filter: string, section: AsbSettingsSection, reason: string | undefined): AsbViolation {
  const muteMinutes = 'muteMinutes' in section ? section.muteMinutes : undefined;
  return {
    filter,
    reason,
    action: section.action,
    muteMinutes: muteMinutes || 60,
  };
}

/**
 * Прогоняет сообщение через все включённые фильтры.
 * Возвращает первое сработавшее правило или null.
 */
export async function runFilters({
  msg,
  chatId,
  userId,
  settings,
  trackCounters = true,
  locale = DEFAULT_LOCALE as string,
}: {
  msg: AsbTelegramMessage;
  chatId: AsbChatId;
  userId: number;
  settings: AsbSettings;
  trackCounters?: boolean;
  locale?: string;
}): Promise<AsbViolation | null> {
  const text = msg.text || msg.caption || '';

  if (settings.forwards.enabled && isChannelForward(msg)) {
    return makeViolation('forwards', settings.forwards, t(locale, 'mod.reason.forwards'));
  }
  if (text && settings.links.enabled) {
    const r = analyzeLinks(text, settings.links, locale);
    if (r.hit) return makeViolation('links', settings.links, r.reason);
  }
  if (text && settings.stopWords.enabled) {
    const r = analyzeStopWords(text, settings.stopWords, locale);
    if (r.hit) return makeViolation('stopWords', settings.stopWords, r.reason);
  }
  if (text && settings.caps.enabled) {
    const r = analyzeCaps(text, settings.caps, locale);
    if (r.hit) return makeViolation('caps', settings.caps, r.reason);
  }
  if (text && settings.emoji.enabled) {
    const r = analyzeEmoji(text, settings.emoji, locale);
    if (r.hit) return makeViolation('emoji', settings.emoji, r.reason);
  }

  const now = Date.now();

  if (trackCounters && settings.flood.enabled) {
    let violation: AsbViolation | null = null;
    try {
      violation = await withLock(`lock:flood:${chatId}:${userId}`, async () => {
        const key = `flood:${chatId}:${userId}`;
        const windowMs = settings.flood.windowSec * 1000;
        const rawList = await getJSON<unknown[]>(key, []);
        const list = (Array.isArray(rawList) ? rawList : []).filter((ts): ts is number => typeof ts === 'number' && ts > now - windowMs);
        list.push(now);
        if (list.length >= settings.flood.count) {
          await kvDel(key);
          return makeViolation(
            'flood',
            settings.flood,
            t(locale, 'mod.reason.flood', { count: list.length, seconds: settings.flood.windowSec })
          );
        }
        await setJSON(key, list, settings.flood.windowSec + 5);
        return null;
      });
    } catch (error) {
      if (!isLockTimeout(error)) throw error;
      logger.warn('[filters] flood lock timeout, counter skipped:', chatId, userId);
    }
    if (violation) return violation;
  }

  const dupText = text.trim();
  if (trackCounters && settings.duplicates.enabled && dupText.length >= 3) {
    let violation: AsbViolation | null = null;
    try {
      violation = await withLock(`lock:dup:${chatId}:${userId}`, async () => {
        const key = `dup:${chatId}:${userId}`;
        const windowMs = settings.duplicates.windowSec * 1000;
        const h = hashText(dupText);
        const rawList = await getJSON<unknown[]>(key, []);
        const list = (Array.isArray(rawList) ? rawList : []).filter(
          (item): item is { h: string; t: number } =>
            Boolean(item) && typeof (item as { t?: unknown }).t === 'number' && (item as { t: number }).t > now - windowMs
        );
        list.push({ h, t: now });
        const same = list.filter((item) => item.h === h).length;
        if (same >= settings.duplicates.count) {
          await kvDel(key);
          return makeViolation(
            'duplicates',
            settings.duplicates,
            t(locale, 'mod.reason.duplicates', { count: same })
          );
        }
        await setJSON(key, list.slice(-50), settings.duplicates.windowSec + 5);
        return null;
      });
    } catch (error) {
      if (!isLockTimeout(error)) throw error;
      logger.warn('[filters] duplicates lock timeout, counter skipped:', chatId, userId);
    }
    if (violation) return violation;
  }

  return null;
}
