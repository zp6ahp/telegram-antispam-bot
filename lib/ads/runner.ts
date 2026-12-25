import type { AsbAd, AsbChatAdsResult, AsbChatId, AsbDueAdsResult, AsbTelegramApi } from '@/types/domain.ts';
import { setMembers } from '../store.ts';
import { saveAds } from './repository.ts';
import { ADS_CHATS_KEY } from './keys.ts';
import { acquireAdsLock, releaseAdsLock, refreshAdsLock } from './lock.ts';
import { processDeletions } from './deletions.ts';
import { processChatAds } from './process-chat.ts';
import { logger } from '../logger.ts';

export { RETRY_BASE_MS, MAX_RETRY_DELAY_MS, MAX_AD_RETRIES } from './result.ts';

/**
 * Обрабатывает все посты, у которых наступило время отправки, и очередь автоудалений.
 * Защищено блокировкой в Redis от одновременного запуска (cron + ручной вызов).
 * Обработка каждого чата изолирована: ошибка одного чата не останавливает остальные.
 */
export async function processDueAds(
  api: AsbTelegramApi,
  { now = Date.now(), saveAdsFn = saveAds }: { now?: number; saveAdsFn?: (chatId: AsbChatId, ads: AsbAd[]) => Promise<unknown> } = {}
): Promise<AsbDueAdsResult> {
  const token = await acquireAdsLock(0);
  if (!token) {
    return { ok: true, locked: true, sent: 0, failed: 0, skipped: 0, recovered: 0, deleted: 0, chats: 0 };
  }

  try {
    const chatIds = await setMembers(ADS_CHATS_KEY);
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let recovered = 0;
    for (const chatIdStr of chatIds) {
      try {
        const res = await processChatAds({
          api,
          chatIdStr,
          now,
          saveAdsFn,
          refreshLock: () => refreshAdsLock(token),
        });
        sent += res.sent;
        failed += res.failed;
        skipped += res.skipped;
        recovered += res.recovered;
      } catch (error) {
        const e = error as { partial?: Partial<AsbChatAdsResult>; message?: string } | null | undefined;
        if (e?.partial) {
          sent += e.partial.sent || 0;
          failed += e.partial.failed || 0;
          skipped += e.partial.skipped || 0;
          recovered += e.partial.recovered || 0;
        }
        logger.error('[ads] chat processing failed:', chatIdStr, e?.message || error);
      }
    }
    const deleted = await processDeletions(api, now);
    return { ok: true, sent, failed, skipped, recovered, deleted, chats: chatIds.length };
  } finally {
    await releaseAdsLock(token);
  }
}
