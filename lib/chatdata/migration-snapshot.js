// @ts-check
import { getJSON, setMembers } from '../store.js';
import { getSettings } from '../settings-store.js';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.js';
import { getChatInfo } from './info.js';

/**
 * Снимает состояние старого и нового чата до начала миграции:
 * данные старого чата, ключи нового чата и membership-сеты.
 * @param {{ oldId: any, newId: any, newKeys: Record<string, string> }} input
 * @returns {Promise<any>}
 */
export async function captureMigrationSnapshot({ oldId, newId, newKeys }) {
  const [oldInfo, oldSettings, oldStats, oldLogs, oldCaptchas, oldAds, oldAdDeletions] =
    await Promise.all([
      getChatInfo(oldId),
      getSettings(oldId),
      getJSON(`chat:stats:${oldId}`, null),
      getJSON(`chat:logs:${oldId}`, null),
      getJSON(`captchas:${oldId}`, null),
      getJSON(`ads:${oldId}`, null),
      getJSON(AD_DELETIONS_KEY, null),
    ]);
  const old = {
    info: oldInfo,
    settings: oldSettings,
    stats: oldStats,
    logs: oldLogs,
    captchas: oldCaptchas,
    ads: oldAds,
    adDeletions: oldAdDeletions,
  };
  const entries = Object.entries(newKeys);
  const beforeValues = await Promise.all(entries.map(([, key]) => getJSON(key, null)));
  const newBefore = Object.fromEntries(entries.map(([name], i) => [name, beforeValues[i]]));
  const chatsBefore = await setMembers('chats');
  const adsChatsBefore = await setMembers(ADS_CHATS_KEY);
  return {
    oldId: String(oldId),
    newId: String(newId),
    old,
    newKeys,
    newBefore,
    chatsBefore,
    adsChatsBefore,
    movedKeys: [],
  };
}
