import { getWarns, saveWarns, bumpStats } from '../chatdata.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { executePunishment } from './punishments.js';

/**
 * Выдаёт пользователю предупреждение. Если достигнут лимит — выполняет наказание
 * и очищает список предупреждений.
 */
export async function warnUser({ api, chatId, settings, user, reason, by = 'bot', filter = null }) {
  const max = settings.warnings.max;
  const expires = settings.warnings.expireDays;
  const warns = await getWarns(chatId, user.id, expires);
  warns.push({ reason: truncate(reason || 'Нарушение правил', 300), at: Date.now(), by });

  await bumpStats(chatId, { warns: 1 });

  if (warns.length >= max) {
    await saveWarns(chatId, user.id, [], expires);
    const punishment = settings.warnings.action;
    const minutes = settings.warnings.muteMinutes;
    const res = await executePunishment(api, chatId, user.id, punishment, minutes);
    if (res.ok) await bumpStats(chatId, { punishments: 1 });
    return {
      count: warns.length,
      max,
      punished: true,
      punishment,
      muteMinutes: minutes,
      error: res.ok ? '' : res.error,
    };
  }

  await saveWarns(chatId, user.id, warns, expires);
  return { count: warns.length, max, punished: false };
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
