// @ts-check
import crypto from 'node:crypto';
import { getJSON, setJSON, setAdd, setRemove } from '../store.js';
import { computeNextRun, initialNextRun } from './schedule.js';
import { ADS_CHATS_KEY } from './keys.js';
import { acquireAdsLock, releaseAdsLock } from './lock.js';
export const ADS_BUSY_ERROR = 'ADS_BUSY';

/** @returns {Error & { code: string }} */
function busyError() {
  /** @type {Error & { code: string }} */
  const error = /** @type {any} */ (new Error(ADS_BUSY_ERROR));
  error.code = 'ADS_BUSY';
  return error;
}

/** @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
async function withAdsLock(fn) {
  const token = await acquireAdsLock(3000);
  if (!token) throw busyError();
  try {
    return await fn();
  } finally {
    await releaseAdsLock(token);
  }
}

/** @param {any} chatId @returns {string} */
const adsKey = (chatId) => `ads:${chatId}`;

/** @param {any} chatId @returns {Promise<AsbAd[]>} */
export async function getAds(chatId) {
  const raw = await getJSON(adsKey(String(chatId)), []);
  return Array.isArray(raw) ? raw : [];
}

/** @param {any} chatId @param {AsbAd[]} ads @returns {Promise<void>} */
export async function saveAds(chatId, ads) {
  const id = String(chatId);
  await setJSON(adsKey(id), ads);
  if (ads.length) await setAdd(ADS_CHATS_KEY, id);
  else await setRemove(ADS_CHATS_KEY, id);
}

/** @param {any} chatId @param {AsbAdFields} fields @returns {Promise<AsbAd>} */
export async function createAd(chatId, fields) {
  return withAdsLock(async () => {
    const ads = await getAds(chatId);
    const now = Date.now();
    /** @type {AsbAd} */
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
  });
}

/** @param {any} chatId @param {any} id @param {AsbAdFields} fields @returns {Promise<AsbAd | null>} */
export async function updateAd(chatId, id, fields) {
  return withAdsLock(async () => {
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
    }

    /** @type {AsbAd} */
    const updated = {
      ...old,
      ...fields,
      nextRunAt,
      updatedAt: now,
    };
    ads[idx] = updated;
    await saveAds(chatId, ads);
    return updated;
  });
}

/** @param {any} chatId @param {any} id @returns {Promise<boolean>} */
export async function deleteAd(chatId, id) {
  return withAdsLock(async () => {
    const ads = await getAds(chatId);
    const next = ads.filter((a) => a.id !== id);
    if (next.length === ads.length) return false;
    await saveAds(chatId, next);
    return true;
  });
}
