import { getJSON, setJSON, kvDel } from './store.js';
import { getWarns, saveWarns, bumpStats, addLog } from './chatdata.js';
import { getApi, tg, sendNotice } from './telegram.js';
import { escapeHtml, mention, truncate, formatDuration } from './format.js';
import { FILTER_LABELS, LOG_LABELS } from './labels.js';

export { FILTER_LABELS, LOG_LABELS };

// ---------- permissions ----------

export const MUTE_PERMISSIONS = {
  can_send_messages: false,
  can_send_audios: false,
  can_send_documents: false,
  can_send_photos: false,
  can_send_videos: false,
  can_send_video_notes: false,
  can_send_voice_notes: false,
  can_send_polls: false,
  can_send_other_messages: false,
  can_add_web_page_previews: false,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
  can_manage_topics: false,
};

export const UNMUTE_PERMISSIONS = {
  can_send_messages: true,
  can_send_audios: true,
  can_send_documents: true,
  can_send_photos: true,
  can_send_videos: true,
  can_send_video_notes: true,
  can_send_voice_notes: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
  can_manage_topics: false,
};

export async function muteMember(api, chatId, userId, minutes) {
  const safeMinutes = Math.max(1, Number(minutes) || 60);
  const untilDate = Math.floor((Date.now() + safeMinutes * 60000) / 1000);
  const res = await tg(
    api.restrictChatMember(chatId, userId, MUTE_PERMISSIONS, {
      until_date: untilDate,
      use_independent_chat_permissions: true,
    })
  );
  if (!res.ok) console.warn('[mute]', chatId, userId, res.error);
  return res;
}

/** Снимает ограничения, возвращая права по умолчанию для чата. */
export async function restorePermissions(api, chatId, userId) {
  let permissions = UNMUTE_PERMISSIONS;
  try {
    const chat = await api.getChat(chatId);
    if (chat?.permissions && typeof chat.permissions === 'object') {
      permissions = chat.permissions;
    }
  } catch {
    /* используем права по умолчанию */
  }
  const res = await tg(
    api.restrictChatMember(chatId, userId, permissions, {
      use_independent_chat_permissions: true,
    })
  );
  if (!res.ok) console.warn('[unmute]', chatId, userId, res.error);
  return res;
}

/**
 * Выполняет наказание: mute | kick | ban.
 * @returns {Promise<{ok:boolean, error?:string}>}
 */
export async function executePunishment(api, chatId, userId, action, minutes = 60) {
  if (action === 'mute') {
    return muteMember(api, chatId, userId, minutes);
  }
  if (action === 'kick') {
    const ban = await tg(api.banChatMember(chatId, userId));
    if (!ban.ok) {
      console.warn('[kick] ban failed:', ban.error);
      return ban;
    }
    await tg(api.unbanChatMember(chatId, userId, { only_if_banned: true }));
    return { ok: true };
  }
  if (action === 'ban') {
    const res = await tg(api.banChatMember(chatId, userId));
    if (!res.ok) console.warn('[ban]', res.error);
    return res;
  }
  return { ok: true };
}

// ---------- text analysis ----------

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;
const HOMOGLYPHS = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  i: 'и',
};

/** Приводит текст к виду, устойчивому к обходам фильтра (регистр, латиница-двойники, zero-width). */
export function normalizeText(text) {
  let s = String(text || '')
    .normalize('NFKC')
    .toLowerCase();
  s = s.replace(ZERO_WIDTH_RE, '');
  s = s.replace(/[a-z]/g, (ch) => HOMOGLYPHS[ch] || ch);
  s = s
    .replace(/ё/g, 'е')
    .replace(/[ії]/g, 'и')
    .replace(/є/g, 'е')
    .replace(/ґ/g, 'г');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi;
const INVITE_RE = /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)[^\s<>"']+/gi;
const EXPLICIT_URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const BARE_DOMAIN_RE =
  /(?<![\p{L}\p{N}@._-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?(?:\/[^\s<>"']*)?/giu;
const FILE_TLDS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'pdf', 'doc', 'docx', 'xls', 'xlsx',
  'ppt', 'pptx', 'zip', 'rar', '7z', 'tar', 'gz', 'mp3', 'wav', 'ogg', 'flac', 'mp4', 'mov', 'avi',
  'mkv', 'webm', 'exe', 'apk', 'dmg', 'txt', 'csv', 'json', 'html', 'css', 'js',
]);

function isInviteUrl(url) {
  return /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)/i.test(String(url || ''));
}

function extractHost(url) {
  let s = String(url || '')
    .toLowerCase()
    .trim();
  const hasProtocol = /^[a-z]+:\/\//.test(s);
  s = s.replace(/^[a-z]+:\/\//, '');
  if (!hasProtocol) s = s.replace(/^www\./, '');
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, '');
  return s;
}

function hostAllowed(host, allowed) {
  for (const raw of allowed || []) {
    const d = String(raw || '').toLowerCase();
    if (!d) continue;
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

/**
 * Проверяет текст на ссылки, инвайты, email и @username.
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeLinks(text, st) {
  const raw = String(text || '');
  let work = raw;

  if (st.allowEmails) {
    work = work.replace(EMAIL_RE, ' ');
  } else {
    const emails = raw.match(EMAIL_RE);
    if (emails && emails.length) {
      return { hit: true, reason: `E-mail адрес: ${truncate(emails[0], 60)}` };
    }
  }

  if (st.blockInvites) {
    const invites = work.match(INVITE_RE);
    if (invites && invites.length) {
      return { hit: true, reason: `Приглашение в другой чат: ${truncate(invites[0], 60)}` };
    }
  }

  const candidates = [];
  EXPLICIT_URL_RE.lastIndex = 0;
  BARE_DOMAIN_RE.lastIndex = 0;
  let m;
  while ((m = EXPLICIT_URL_RE.exec(work))) candidates.push(m[0]);
  while ((m = BARE_DOMAIN_RE.exec(work))) candidates.push(m[0]);

  const offenders = [];
  const seen = new Set();
  for (const cand of candidates) {
    if (isInviteUrl(cand)) continue; // инвайты обработаны выше
    const host = extractHost(cand);
    if (!host) continue;
    const tld = host.split('.').pop() || '';
    if (FILE_TLDS.has(tld)) continue;
    if (hostAllowed(host, st.allowDomains)) continue;
    if (seen.has(host)) continue;
    seen.add(host);
    offenders.push(host);
    if (offenders.length >= 5) break;
  }

  if (offenders.length) {
    return { hit: true, reason: `Запрещённая ссылка: ${offenders.slice(0, 3).join(', ')}` };
  }

  if (st.blockUsernames) {
    const usernameRe = /(^|[^\p{L}\p{N}_@])@([a-zA-Z][a-zA-Z0-9_]{3,31})\b/gu;
    const usernames = [];
    let u;
    while ((u = usernameRe.exec(work))) usernames.push(`@${u[2]}`);
    if (usernames.length) {
      return { hit: true, reason: `Упоминание username: ${usernames.slice(0, 3).join(', ')}` };
    }
  }

  return { hit: false };
}

/**
 * Проверяет текст на стоп-слова (обычные или regex).
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeStopWords(text, st) {
  const words = st.words || [];
  if (!words.length) return { hit: false };

  if (st.useRegex) {
    const raw = String(text || '');
    for (const pattern of words) {
      try {
        const re = new RegExp(pattern, 'iu');
        if (re.test(raw)) {
          return { hit: true, reason: `Стоп-слово (regex): ${truncate(pattern, 60)}` };
        }
      } catch {
        /* некорректное выражение пропускаем */
      }
    }
    return { hit: false };
  }

  const norm = normalizeText(text);
  if (!norm) return { hit: false };
  const compact = norm.replace(/[^\p{L}\p{N}]+/gu, '');

  for (const word of words) {
    const nw = normalizeText(word);
    if (!nw) continue;
    if (st.matchSubstring) {
      if (norm.includes(nw)) {
        return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
      }
      const nwc = nw.replace(/[^\p{L}\p{N}]+/gu, '');
      if (nwc.length >= 5 && compact.includes(nwc)) {
        return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
      }
    } else {
      try {
        const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(nw)}(?=$|[^\\p{L}\\p{N}])`, 'u');
        if (re.test(norm)) {
          return { hit: true, reason: `Стоп-слово: «${truncate(word, 60)}»` };
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { hit: false };
}

export function analyzeCaps(text, st) {
  const letters = Array.from(String(text || '')).filter((c) => /\p{L}/u.test(c));
  if (letters.length < st.minLength) return { hit: false };
  const upper = letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length;
  const percent = Math.round((upper / letters.length) * 100);
  if (percent >= st.percent) {
    return { hit: true, reason: `Слишком много заглавных букв (${percent}%)` };
  }
  return { hit: false };
}

export function analyzeEmoji(text, st) {
  const matches = String(text || '').match(/\p{Extended_Pictographic}/gu) || [];
  if (matches.length > st.maxCount) {
    return { hit: true, reason: `Слишком много эмодзи (${matches.length})` };
  }
  return { hit: false };
}

export function isChannelForward(msg) {
  if (!msg || msg.is_automatic_forward) return false;
  if (msg.forward_origin?.type === 'channel') return true;
  if (msg.forward_from_chat?.type === 'channel') return true;
  return false;
}

export function hashText(text) {
  const s = normalizeText(text);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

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
export async function runFilters({ msg, chatId, userId, settings }) {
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

  if (settings.flood.enabled) {
    const key = `flood:${chatId}:${userId}`;
    const windowMs = settings.flood.windowSec * 1000;
    const list = (await getJSON(key, [])).filter((t) => typeof t === 'number' && t > now - windowMs);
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
  }

  const dupText = text.trim();
  if (settings.duplicates.enabled && dupText.length >= 3) {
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
  }

  return null;
}

// ---------- warnings ----------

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

// ---------- logging ----------

function channelMessage(chatTitle, entry) {
  const label = LOG_LABELS[entry.type] || entry.type;
  const lines = [`🛡️ <b>${escapeHtml(label)}</b>`];
  if (chatTitle) lines.push(`Чат: ${escapeHtml(chatTitle)}`);
  if (entry.userId) {
    lines.push(`Пользователь: ${mention({ id: entry.userId, first_name: entry.userName || `ID ${entry.userId}` })}`);
  }
  if (entry.filter && FILTER_LABELS[entry.filter]) lines.push(`Фильтр: ${FILTER_LABELS[entry.filter]}`);
  if (entry.reason) lines.push(`Причина: ${escapeHtml(truncate(entry.reason, 300))}`);
  if (entry.snippet) lines.push(`Сообщение: <blockquote>${escapeHtml(truncate(entry.snippet, 200))}</blockquote>`);
  if (entry.minutes) lines.push(`Длительность: ${formatDuration(entry.minutes * 60000)}`);
  if (entry.count && entry.max) lines.push(`Предупреждения: ${entry.count}/${entry.max}`);
  if (entry.by) lines.push(`Модератор: ${escapeHtml(entry.by)}`);
  if (entry.error) lines.push(`Ошибка: ${escapeHtml(truncate(entry.error, 200))}`);
  return lines.join('\n');
}

export async function logEvent({ api, chatId, chatTitle, settings, entry }) {
  const saved = await addLog(chatId, entry);
  if (settings?.logChannelId) {
    const res = await tg(
      api.sendMessage(settings.logChannelId, channelMessage(chatTitle, entry), {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      })
    );
    if (!res.ok) console.warn('[logChannel]', res.error);
  }
  return saved;
}

// ---------- applying violation ----------

export async function applyViolation({ api, chatId, chat, settings, message, user, violation }) {
  const userId = user.id;
  const userName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || `ID ${userId}`;
  const chatTitle = chat?.title || '';
  const reason = violation.reason;
  const filter = violation.filter;
  const filterLabel = FILTER_LABELS[filter] || filter;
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
  const section = filterActions[filter] || {
    action: violation.action,
    muteMinutes: violation.muteMinutes,
  };
  let action = section.action;
  let minutes = section.muteMinutes || 60;
  let warnResult = null;
  let error = '';

  if (settings.deleteSpam && message?.message_id) {
    const del = await tg(api.deleteMessage(chatId, message.message_id));
    if (!del.ok) {
      error = del.error;
      console.warn('[moderation] deleteMessage:', del.error);
    }
  }

  await bumpStats(chatId, { spam: 1 });

  let notice = '';
  let logType = action;

  if (action === 'warn') {
    warnResult = await warnUser({
      api,
      chatId,
      settings,
      user,
      reason,
      by: 'bot',
      filter,
    });
    logType = warnResult.punished ? 'warn_max' : 'warn';
    notice = buildWarnNotice(user, reason, warnResult);
    if (warnResult.error) error = warnResult.error;
  } else if (action === 'mute' || action === 'kick' || action === 'ban') {
    const res = await executePunishment(api, chatId, userId, action, minutes);
    if (res.ok) {
      await bumpStats(chatId, { punishments: 1 });
      if (action === 'mute') {
        notice = `🔇 ${mention(user)} переведён(а) в мут на ${formatDuration(
          minutes * 60000
        )}.\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      } else if (action === 'kick') {
        notice = `👟 ${mention(user)} исключён(а) из чата.\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      } else {
        notice = `🚫 ${mention(user)} забанен(а).\nПричина: ${escapeHtml(truncate(reason, 300))}`;
      }
    } else {
      error = res.error;
    }
  } else {
    action = 'delete';
    logType = 'delete';
  }

  // Для "удалять + мут" в настройках ссылок/стоп-слов у сработавшего фильтра
  // может быть своя длительность мута; для капса/эмодзи/пересылок — 60 минут по умолчанию.
  await logEvent({
    api,
    chatId,
    chatTitle,
    settings,
    entry: {
      type: logType,
      userId,
      userName,
      reason,
      filter,
      by: 'Автомодерация',
      ...(warnResult ? { count: warnResult.count, max: warnResult.max } : {}),
      ...(action === 'mute' ? { minutes } : {}),
      ...(warnResult?.punished && warnResult.punishment === 'mute' ? { minutes: warnResult.muteMinutes } : {}),
      ...(error ? { error } : {}),
    },
  });

  if (notice && !settings.silentMode) {
    try {
      await sendNotice(api, chatId, notice, settings);
    } catch (e) {
      console.warn('[moderation] notice failed:', e?.message || e);
    }
  }

  return {
    filter: filterLabel,
    action: warnResult?.punished ? `warn(${warnResult.punishment})` : action,
    reason,
    warnResult,
    error,
  };
}

export { getApi };
