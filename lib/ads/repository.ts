// @ts-check
import crypto from 'node:crypto';
import { getJSON, setJSON, setAdd, setRemove } from '../store.ts';
import { computeNextRun, initialNextRun } from './schedule.ts';
import { ADS_CHATS_KEY } from './keys.ts';
import { acquireAdsLock, releaseAdsLock } from './lock.ts';
export const ADS_BUSY_ERROR = 'ADS_BUSY';

function busyError(): Error & { code: string } {
  const error = new Error(ADS_BUSY_ERROR) as Error & { code: string };
  error.code = 'ADS_BUSY';
  return error;
}

async function withAdsLock<T>(fn: () => Promise<T>): Promise<T> {
  const token = await acquireAdsLock(3000);
  if (!token) throw busyError();
  try {
    return await fn();
  } finally {
    await releaseAdsLock(token);
  }
}

const adsKey = (chatId: any): string => `ads:${chatId}`;

export async function getAds(chatId: any): Promise<AsbAd[]> {
  const raw = await getJSON(adsKey(String(chatId)), []);
  return Array.isArray(raw) ? raw : [];
}

export async function saveAds(chatId: any, ads: AsbAd[]): Promise<void> {
  const id = String(chatId);
  await setJSON(adsKey(id), ads);
  if (ads.length) await setAdd(ADS_CHATS_KEY, id);
  else await setRemove(ADS_CHATS_KEY, id);
}

export async function createAd(chatId: any, fields: AsbAdFields): Promise<AsbAd> {
  return withAdsLock(async () => {
    const ads = await getAds(chatId);
    const now = Date.now();
    const ad: AsbAd = {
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

export async function updateAd(chatId: any, id: any, fields: AsbAdFields): Promise<AsbAd | null> {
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

    const updated: AsbAd = {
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

export async function deleteAd(chatId: any, id: any): Promise<boolean> {
  return withAdsLock(async () => {
    const ads = await getAds(chatId);
    const next = ads.filter((a) => a.id !== id);
    if (next.length === ads.length) return false;
    await saveAds(chatId, next);
    return true;
  });
}
