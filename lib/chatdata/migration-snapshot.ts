import { getJSON, setMembers } from '../store.ts';
import { getSettings } from '../settings-store.ts';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.ts';
import { getChatInfo } from './info.ts';

export interface MigrationMovedKey {
  from: string;
  to: string;
}

export interface MigrationSnapshotOld {
  info: AsbChatInfo | null;
  settings: AsbSettings;
  stats: any;
  logs: any;
  captchas: any;
  ads: any;
  adDeletions: any;
}

export interface MigrationSnapshot {
  oldId: string;
  newId: string;
  old: MigrationSnapshotOld;
  newKeys: Record<string, string>;
  newBefore: Record<string, any>;
  chatsBefore: any;
  adsChatsBefore: any;
  movedKeys: MigrationMovedKey[];
  startedAt?: number;
}

/**
 * Снимает состояние старого и нового чата до начала миграции:
 * данные старого чата, ключи нового чата и membership-сеты.
 */
export async function captureMigrationSnapshot({
  oldId,
  newId,
  newKeys,
}: {
  oldId: any;
  newId: any;
  newKeys: Record<string, string>;
}): Promise<MigrationSnapshot> {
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
  const old: MigrationSnapshotOld = {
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
