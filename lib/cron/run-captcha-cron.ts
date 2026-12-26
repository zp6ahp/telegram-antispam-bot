import { getChatIds, getChatInfo, getSettings } from '../chatdata.ts';
import { processExpiredCaptchas } from '../captcha.ts';
import { getApi } from '../telegram.ts';
import type { AsbProcessExpiredFn, AsbTelegramApi } from '@/types/domain.ts';
import { errorMessage } from '../errors.ts';
import { logger } from '../logger.ts';
import { processBotMessageDeletions } from '../bot-cleanup.ts';

/** Обрабатывает просроченные капчи по всем активным чатам с изоляцией ошибок. */
export async function runCaptchaCron({
  api = null,
  processExpired = processExpiredCaptchas,
}: { api?: AsbTelegramApi | null; processExpired?: AsbProcessExpiredFn } = {}) {
  const botApi = api || (await getApi());
  const ids = await getChatIds();
  let processed = 0;
  const details = [];
  const errors = [];
  for (const id of ids) {
    try {
      const info = await getChatInfo(id);
      if (!info?.active) continue;
      const settings = await getSettings(id);
      if (!settings.enabled) continue;
      const count = await processExpired({
        api: botApi,
        chatId: id,
        chatTitle: info.title || '',
        settings,
      });
      if (count) {
        processed += count;
        details.push({ chatId: Number(id), processed: count });
      }
    } catch (chatError) {
      logger.warn('[cron] chat processing failed:', id, errorMessage(chatError));
      errors.push({ chatId: Number(id), error: errorMessage(chatError).slice(0, 200) });
    }
  }
  let botDeleted = 0;
  try {
    botDeleted = await processBotMessageDeletions(botApi, Date.now());
  } catch (cleanupError) {
    logger.warn('[cron] bot cleanup failed:', errorMessage(cleanupError));
  }
  return {
    ok: true,
    chats: ids.length,
    processed,
    details,
    botDeleted,
    ...(errors.length ? { errors } : {}),
  };
}
