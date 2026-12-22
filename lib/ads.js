import crypto from 'node:crypto';
import { getJSON, setJSON, setAdd, setRemove, setMembers, kvSetNX, kvDel } from './store.js';
import { tg } from './telegram.js';

/**
 * Рекламные (анонсные) посты от имени бота по расписанию.
 * Хранятся в Redis: ads:<chat_id> — массив постов, ads:chats — множество chat_id с постами,
 * ads:deletions — очередь автоудалений. Отправка по расписанию — через /api/cron/ads.
 */

const ADS_CHATS_KEY = 'ads:chats';
const DELETIONS_KEY = 'ads:deletions';
const LOCK_KEY = 'ads:lock';
const CRON_HEARTBEAT_KEY = 'cron:ads:last';
const adsKey = (chatId) => `ads:${chatId}`;

const WEEKDAY_TO_ISO = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'];

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function tzParts(ts, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = {};
  for (const p of fmt.formatToParts(new Date(ts))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAY_TO_ISO[parts.weekday] || 1,
  };
}

/** UTC-время, соответствующее локальным дате/времени в часовом поясе timeZone. */
function zonedToUtc(y, m, d, hh, mm, timeZone) {
  const target = Date.UTC(y, m - 1, d, hh, mm, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = asUtc - guess;
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

function parseTime(value) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!m) return [12, 0];
  return [Number(m[1]), Number(m[2])];
}

function nextDaily(schedule, fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add < 4; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 86400000;
}

function nextWeekly(schedule, fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const days = Array.isArray(schedule.days) ? schedule.days : [];
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add <= 8; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const iso = base.getUTCDay() || 7;
    if (!days.includes(iso)) continue;
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 7 * 86400000;
}

/** Следующий момент запуска расписания строго после fromTs. */
export function computeNextRun(schedule, fromTs = Date.now()) {
  const s = schedule || {};
  if (s.type === 'once') return Math.max(0, Number(s.runAt) || 0);
  if (s.type === 'interval') {
    const hours = Math.max(1, Math.min(168, Number(s.intervalHours) || 24));
    return fromTs + hours * 3600000;
  }
  if (s.type === 'weekly') return nextWeekly(s, fromTs);
  return nextDaily(s, fromTs);
}

/** Валидация и нормализация полей рекламного поста из формы/API. */
export function normalizeAdInput(input = {}) {
  const errors = [];
  const name = String(input.name ?? '').trim().slice(0, 120) || 'Без названия';
  const text = String(input.text ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) errors.push('Текст сообщения обязателен.');
  if (text.length > 4096) errors.push('Текст слишком длинный (максимум 4096 символов).');

  const photoUrl = String(input.photoUrl ?? '').trim();
  if (photoUrl && !isHttpUrl(photoUrl)) errors.push('Ссылка на фото должна начинаться с http:// или https://');
  if (photoUrl && text.length > 1024) errors.push('Для сообщения с фото подпись не длиннее 1024 символов.');

  const buttonText = String(input.buttonText ?? '').trim();
  const buttonUrl = String(input.buttonUrl ?? '').trim();
  if (buttonText && !buttonUrl) errors.push('Укажите ссылку для кнопки.');
  if (buttonUrl && !buttonText) errors.push('Укажите текст кнопки.');
  if (buttonText.length > 64) errors.push('Текст кнопки — максимум 64 символа.');
  if (buttonUrl && !isHttpUrl(buttonUrl)) errors.push('Ссылка кнопки должна начинаться с http:// или https://');

  const src = input.schedule && typeof input.schedule === 'object' ? input.schedule : {};
  const type = SCHEDULE_TYPES.includes(src.type) ? src.type : 'daily';
  const timezone = isValidTimeZone(src.timezone) ? src.timezone : 'UTC';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(src.time || '')) ? String(src.time) : '12:00';

  let runAt = 0;
  let intervalHours = 24;
  let days = [];

  if (type === 'once') {
    runAt = Math.round(Number(src.runAt) || 0);
    if (!runAt || runAt < 0) errors.push('Укажите дату и время отправки.');
  }
  if (type === 'weekly') {
    days = Array.isArray(src.days)
      ? [...new Set(src.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort()
      : [];
    if (!days.length) errors.push('Выберите хотя бы один день недели.');
  }
  if (type === 'interval') {
    intervalHours = Math.round(Number(src.intervalHours) || 24);
    if (intervalHours < 1 || intervalHours > 168) errors.push('Интервал — от 1 до 168 часов.');
  }

  const deleteAfterMinutes = Math.max(
    0,
    Math.min(10080, Math.round(Number(input.deleteAfterMinutes) || 0))
  );

  return {
    ok: errors.length === 0,
    errors,
    fields: {
      name,
      text,
      photoUrl,
      buttonText,
      buttonUrl,
      pin: Boolean(input.pin),
      disableNotification: Boolean(input.disableNotification),
      deleteAfterMinutes,
      enabled: input.enabled !== false,
      schedule: { type, time, days, intervalHours, timezone, runAt },
    },
  };
}

function initialNextRun(fields, now = Date.now()) {
  if (!fields.enabled) return 0;
  if (fields.schedule.type === 'once') return fields.schedule.runAt;
  return computeNextRun(fields.schedule, now);
}

// ---------- storage ----------

export async function getAds(chatId) {
  const raw = await getJSON(adsKey(String(chatId)), []);
  return Array.isArray(raw) ? raw : [];
}

export async function saveAds(chatId, ads) {
  const id = String(chatId);
  await setJSON(adsKey(id), ads);
  if (ads.length) await setAdd(ADS_CHATS_KEY, id);
  else await setRemove(ADS_CHATS_KEY, id);
}

export async function createAd(chatId, fields) {
  const ads = await getAds(chatId);
  const now = Date.now();
  const ad = {
    id: crypto.randomUUID(),
    chatId: Number(chatId),
    ...fields,
    nextRunAt: initialNextRun(fields, now),
    sentCount: 0,
    lastRunAt: 0,
    lastError: '',
    createdAt: now,
    updatedAt: now,
  };
  ads.push(ad);
  await saveAds(chatId, ads);
  return ad;
}

export async function updateAd(chatId, id, fields) {
  const ads = await getAds(chatId);
  const idx = ads.findIndex((a) => a.id === id);
  if (idx < 0) return null;
  const old = ads[idx];
  const now = Date.now();
  const scheduleChanged = JSON.stringify(old.schedule) !== JSON.stringify(fields.schedule);
  const wasEnabled = Boolean(old.enabled);

  let nextRunAt = old.nextRunAt || 0;
  if (!fields.enabled) {
    nextRunAt = 0;
  } else if (scheduleChanged || !wasEnabled || !nextRunAt) {
    nextRunAt = initialNextRun(fields, now);
  } else if (fields.schedule.type !== 'once' && nextRunAt <= now) {
    nextRunAt = computeNextRun(fields.schedule, now);
  } else if (fields.schedule.type === 'once' && scheduleChanged) {
    nextRunAt = fields.schedule.runAt;
  }

  const updated = {
    ...old,
    ...fields,
    nextRunAt,
    updatedAt: now,
  };
  ads[idx] = updated;
  await saveAds(chatId, ads);
  return updated;
}

export async function deleteAd(chatId, id) {
  const ads = await getAds(chatId);
  const next = ads.filter((a) => a.id !== id);
  if (next.length === ads.length) return false;
  await saveAds(chatId, next);
  return true;
}

// ---------- sending ----------

async function queueDeletion(chatId, messageId, deleteAt) {
  const raw = await getJSON(DELETIONS_KEY, []);
  const arr = Array.isArray(raw) ? raw : [];
  arr.push({ chatId: Number(chatId), messageId, deleteAt });
  await setJSON(DELETIONS_KEY, arr.slice(-1000));
}

async function processDeletions(api, now) {
  const raw = await getJSON(DELETIONS_KEY, []);
  if (!Array.isArray(raw) || !raw.length) return 0;
  const due = raw.filter((e) => e && e.deleteAt <= now);
  const rest = raw.filter((e) => e && e.deleteAt > now);
  let deleted = 0;
  for (const entry of due) {
    const res = await tg(api.deleteMessage(entry.chatId, entry.messageId));
    if (res.ok) deleted++;
  }
  if (due.length) await setJSON(DELETIONS_KEY, rest);
  return deleted;
}

export async function sendAd(api, chatId, ad) {
  const options = {
    parse_mode: 'HTML',
    disable_notification: Boolean(ad.disableNotification),
  };
  if (ad.buttonText && ad.buttonUrl) {
    options.reply_markup = {
      inline_keyboard: [[{ text: ad.buttonText, url: ad.buttonUrl }]],
    };
  }
  let res;
  if (ad.photoUrl) {
    res = await tg(api.sendPhoto(chatId, ad.photoUrl, { ...options, caption: ad.text }));
  } else {
    res = await tg(api.sendMessage(chatId, ad.text, options));
  }
  if (!res.ok) return { ok: false, error: res.error || 'Ошибка отправки' };

  const messageId = res.result?.message_id;
  if (messageId && ad.pin) {
    await tg(api.pinChatMessage(chatId, messageId, { disable_notification: true }));
  }
  if (messageId && Number(ad.deleteAfterMinutes) > 0) {
    await queueDeletion(chatId, messageId, Date.now() + Number(ad.deleteAfterMinutes) * 60000);
  }
  return { ok: true, messageId };
}

/** Ручная отправка поста из панели («Отправить сейчас»). */
export async function sendAdNow(api, chatId, id) {
  const ads = await getAds(chatId);
  const idx = ads.findIndex((a) => a.id === id);
  if (idx < 0) return { ok: false, error: 'Пост не найден.' };
  const ad = ads[idx];
  const result = await sendAd(api, chatId, ad);
  const now = Date.now();
  ad.lastRunAt = now;
  ad.updatedAt = now;
  if (result.ok) {
    ad.sentCount = (Number(ad.sentCount) || 0) + 1;
    ad.lastError = '';
    if (ad.schedule?.type === 'once') {
      ad.enabled = false;
      ad.nextRunAt = 0;
    }
  } else {
    ad.lastError = result.error || 'Ошибка отправки';
  }
  ads[idx] = ad;
  await saveAds(chatId, ads);
  return result.ok ? { ok: true, ad } : { ok: false, error: ad.lastError, ad };
}

/**
 * Обрабатывает все посты, у которых наступило время отправки, и очередь автоудалений.
 * Защищено блокировкой в Redis от одновременного запуска (cron + ручной вызов).
 */
/** Сохраняет «отстук» cron-запроса для индикации в панели. */
export async function recordCronHeartbeat(result = {}) {
  try {
    const prev = await getCronHeartbeat();
    const entry = {
      at: Date.now(),
      ok: result.ok !== false,
      sent: Number(result.sent) || 0,
      failed: Number(result.failed) || 0,
      deleted: Number(result.deleted) || 0,
      locked: Boolean(result.locked),
      error: result.error ? String(result.error).slice(0, 300) : '',
      runs: (Number(prev?.runs) || 0) + 1,
    };
    await setJSON(CRON_HEARTBEAT_KEY, entry, 30 * 24 * 3600);
    return entry;
  } catch {
    return null;
  }
}

export async function getCronHeartbeat() {
  const raw = await getJSON(CRON_HEARTBEAT_KEY, null);
  return raw && typeof raw === 'object' ? raw : null;
}

export async function processDueAds(api, { now = Date.now() } = {}) {
  let lock = true;
  try {
    lock = await kvSetNX(LOCK_KEY, '1', 55);
  } catch {
    lock = true;
  }
  if (!lock) return { ok: true, locked: true, sent: 0, failed: 0, deleted: 0, chats: 0 };

  try {
    const chatIds = await setMembers(ADS_CHATS_KEY);
    let sent = 0;
    let failed = 0;
    for (const chatIdStr of chatIds) {
      const ads = await getAds(chatIdStr);
      if (!ads.length) {
        await setRemove(ADS_CHATS_KEY, chatIdStr);
        continue;
      }
      let changed = false;
      const chatId = Number(chatIdStr);
      for (const ad of ads) {
        if (!ad.enabled) continue;
        if (!ad.nextRunAt || ad.nextRunAt > now) continue;

        const result = await sendAd(api, chatId, ad);
        ad.lastRunAt = now;
        ad.updatedAt = now;
        if (result.ok) {
          sent++;
          ad.sentCount = (Number(ad.sentCount) || 0) + 1;
          ad.lastError = '';
        } else {
          failed++;
          ad.lastError = result.error || 'Ошибка отправки';
        }
        if (ad.schedule?.type === 'once') {
          ad.enabled = false;
          ad.nextRunAt = 0;
        } else {
          ad.nextRunAt = computeNextRun(ad.schedule, now);
        }
        changed = true;
      }
      if (changed) await saveAds(chatIdStr, ads);
    }

    const deleted = await processDeletions(api, now);
    return { ok: true, sent, failed, deleted, chats: chatIds.length };
  } finally {
    try {
      await kvDel(LOCK_KEY);
    } catch {
      /* ignore */
    }
  }
}
