import type {
  AsbAd,
  AsbAdDeletionEntry,
  AsbCaptchaRecord,
  AsbChatId,
  AsbChatInfo,
  AsbChatStats,
  AsbLogEntry,
  AsbSettings,
} from '@/types/domain.ts';
import { getJSON, getJSONMany, setMembers } from '../store.ts';
import { getSettings } from '../settings-store.ts';
import { ADS_CHATS_KEY, AD_DELETIONS_KEY } from '../ads/keys.ts';
import { BOT_DELETIONS_KEY } from '../deletion-queue.ts';
import { getChatInfo } from './info.ts';

export interface MigrationMovedKey {
  from: string;
  to: string;
}

export interface MigrationSnapshotOld {
  info: AsbChatInfo | null;
  settings: AsbSettings | null;
  stats: AsbChatStats | null;
  logs: AsbLogEntry[] | null;
  captchas: Record<string, AsbCaptchaRecord> | null;
  ads: AsbAd[] | null;
  adDeletions: AsbAdDeletionEntry[] | null;
  botDeletions?: AsbAdDeletionEntry[] | null;
}

export interface MigrationSnapshot {
  oldId: string;
  newId: string;
  old: MigrationSnapshotOld;
  newKeys: Record<string, string>;
  newBefore: Record<string, unknown>;
  chatsBefore: string[];
  adsChatsBefore: string[];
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
  oldId: AsbChatId;
  newId: AsbChatId;
  newKeys: Record<string, string>;
}): Promise<MigrationSnapshot> {
  const [oldInfo, oldSettings, rows] = await Promise.all([
    getChatInfo(oldId),
    getSettings(oldId),
    getJSONMany([
      `chat:stats:${oldId}`,
      `chat:logs:${oldId}`,
      `captchas:${oldId}`,
      `ads:${oldId}`,
      AD_DELETIONS_KEY,
      BOT_DELETIONS_KEY,
    ]),
  ]);
  const old: MigrationSnapshotOld = {
    info: oldInfo,
    settings: oldSettings,
    stats: (rows[0] as AsbChatStats | null) ?? null,
    logs: (rows[1] as AsbLogEntry[] | null) ?? null,
    captchas: (rows[2] as Record<string, AsbCaptchaRecord> | null) ?? null,
    ads: (rows[3] as AsbAd[] | null) ?? null,
    adDeletions: (rows[4] as AsbAdDeletionEntry[] | null) ?? null,
    botDeletions: (rows[5] as AsbAdDeletionEntry[] | null) ?? null,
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
