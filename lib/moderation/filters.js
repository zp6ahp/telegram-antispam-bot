import { getJSON, setJSON, kvDel, withLock, isLockTimeout } from '../store.js';
import {
  analyzeLinks,
  analyzeStopWords,
  analyzeCaps,
  analyzeEmoji,
  isChannelForward,
  hashText,
} from './text-analysis.js';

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
 */
export async function runFilters({ msg, chatId, userId, settings, trackCounters = true }) {
  const text = msg.text || msg.caption || '';

  if (settings.forwards.enabled && isChannelForward(msg)) {
    return makeViolation('forwards', settings.forwards, 'Пересылка из канала');
  }
  if (text && settings.links.enabled) {
    const r = analyzeLinks(text, settings.links);
    if (r.hit) return makeViolation('links', settings.links, r.reason);
  }
  if (text && settings.stopWords.enabled) {
    const r = analyzeStopWords(text, settings.stopWords);
    if (r.hit) return makeViolation('stopWords', settings.stopWords, r.reason);
  }
  if (text && settings.caps.enabled) {
    const r = analyzeCaps(text, settings.caps);
    if (r.hit) return makeViolation('caps', settings.caps, r.reason);
  }
  if (text && settings.emoji.enabled) {
    const r = analyzeEmoji(text, settings.emoji);
    if (r.hit) return makeViolation('emoji', settings.emoji, r.reason);
  }

  const now = Date.now();

  if (trackCounters && settings.flood.enabled) {
    let violation = null;
    try {
      violation = await withLock(`lock:flood:${chatId}:${userId}`, async () => {
        const key = `flood:${chatId}:${userId}`;
        const windowMs = settings.flood.windowSec * 1000;
        const list = (await getJSON(key, [])).filter(
          (t) => typeof t === 'number' && t > now - windowMs
        );
        list.push(now);
        if (list.length >= settings.flood.count) {
          await kvDel(key);
          return makeViolation(
            'flood',
            settings.flood,
            `Флуд: ${list.length} сообщений за ${settings.flood.windowSec} сек.`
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
        const list = (await getJSON(key, [])).filter((item) => item && item.t > now - windowMs);
        list.push({ h, t: now });
        const same = list.filter((item) => item.h === h).length;
        if (same >= settings.duplicates.count) {
          await kvDel(key);
          return makeViolation(
            'duplicates',
            settings.duplicates,
            `Повтор одного и того же сообщения ${same} раз(а)`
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
