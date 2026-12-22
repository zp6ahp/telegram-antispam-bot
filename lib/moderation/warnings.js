import { getWarns, saveWarns, bumpStats } from '../chatdata.js';
import { withLock } from '../store.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { executePunishment } from './punishments.js';

/**
 * Выдаёт пользователю предупреждение. Если достигнут лимит — выполняет наказание
 * и очищает список предупреждений.
 */
export async function warnUser({ api, chatId, settings, user, reason, by = 'bot', filter = null }) {
  return withLock(`lock:warns:${String(chatId)}:${String(user.id)}`, async () => {
    const max = settings.warnings.max;
    const expires = settings.warnings.expireDays;
    const warns = await getWarns(chatId, user.id, expires);
    warns.push({ reason: truncate(reason || 'Нарушение правил', 300), at: Date.now(), by });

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

export function buildWarnNotice(user, reason, w) {
  const who = mention(user);
  const why = escapeHtml(truncate(reason || 'Нарушение правил', 300));
  if (!w.punished) {
    return `⚠️ ${who}, предупреждение ${w.count}/${w.max}.\nПричина: ${why}`;
  }
  if (w.error) {
    return `⚠️ ${who} достиг(ла) лимита предупреждений (${w.count}/${w.max}), но наказание не применено — у бота недостаточно прав.\nПричина: ${why}`;
  }
  if (w.punishment === 'mute') {
    return `🔇 ${who} получил(а) ${w.count}-е предупреждение и переведён(а) в мут на ${formatDuration(
      w.muteMinutes * 60000
    )}.\nПричина: ${why}`;
  }
  if (w.punishment === 'kick') {
    return `👟 ${who} получил(а) ${w.count}-е предупреждение и исключён(а) из чата.\nПричина: ${why}`;
  }
  return `🚫 ${who} получил(а) ${w.count}-е предупреждение и забанен(а).\nПричина: ${why}`;
}
