// @ts-check
import { getJSON, setJSON, kvDel, withLock, isLockTimeout } from '../store.js';
import {
  analyzeLinks,
  analyzeStopWords,
  analyzeCaps,
  analyzeEmoji,
  isChannelForward,
  hashText,
} from './text-analysis.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/** @param {string} filter @param {any} section @param {string|undefined} reason @returns {any} */
function makeViolation(filter, section, reason) {
  return {
    filter,
    reason,
    action: section.action,
    muteMinutes: section.muteMinutes || 60,
  };
}

/**
 * Прогоняет сообщение через все включённые фильтры.
 * Возвращает первое сработавшее правило или null.
 * @param {{ msg: any, chatId: any, userId: any, settings: any, trackCounters?: boolean, locale?: string }} input
 * @returns {Promise<any>}
 */
export async function runFilters({ msg, chatId, userId, settings, trackCounters = true, locale = DEFAULT_LOCALE }) {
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
    let violation = null;
    try {
      violation = await withLock(`lock:flood:${chatId}:${userId}`, async () => {
        const key = `flood:${chatId}:${userId}`;
        const windowMs = settings.flood.windowSec * 1000;
        /** @type {number[]} */
        const list = (await getJSON(key, [])).filter(
          (/** @type {any} */ ts) => typeof ts === 'number' && ts > now - windowMs
        );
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
      console.warn('[filters] flood lock timeout, counter skipped:', chatId, userId);
    }
    if (violation) return violation;
  }

  const dupText = text.trim();
  if (trackCounters && settings.duplicates.enabled && dupText.length >= 3) {
    let violation = null;
    try {
      violation = await withLock(`lock:dup:${chatId}:${userId}`, async () => {
        const key = `dup:${chatId}:${userId}`;
        const windowMs = settings.duplicates.windowSec * 1000;
        const h = hashText(dupText);
        /** @type {any[]} */
        const list = (await getJSON(key, [])).filter((/** @type {any} */ item) => item && item.t > now - windowMs);
        list.push({ h, t: now });
        const same = list.filter((/** @type {any} */ item) => item.h === h).length;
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
      console.warn('[filters] duplicates lock timeout, counter skipped:', chatId, userId);
    }
    if (violation) return violation;
  }

  return null;
}
