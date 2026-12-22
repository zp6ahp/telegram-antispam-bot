import { getJSON, setJSON, setMembers, setRemove, kvSetNX, kvDel } from '../store.js';
import { tg } from '../telegram.js';
import { getAds, saveAds } from './repository.js';
import { computeNextRun } from './schedule.js';

const ADS_CHATS_KEY = 'ads:chats';
const DELETIONS_KEY = 'ads:deletions';
const LOCK_KEY = 'ads:lock';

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
