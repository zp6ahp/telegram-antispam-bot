import { restorePermissions } from '../moderation.ts';
import { updateCaptchaMap } from './store.ts';

/**
 * Пытается снять ограничения после сбоя отправки капчи.
 * Если restore не удался — сохраняет запись restoreOnly для cron/ленивой очистки.
 */
/**
 * @param {{ api: AsbTelegramApi, chatId: any, userId: any, rec: AsbCaptchaRecord, key: string, sendError: string }} input
 * @returns {Promise<AsbPunishResult>}
 */
export async function restoreAfterCaptchaSendFailure({
  api,
  chatId,
  userId,
  rec,
  key,
  sendError,
}: {
  api: AsbTelegramApi;
  chatId: any;
  userId: any;
  rec: AsbCaptchaRecord;
  key: string;
  sendError: string;
}): Promise<AsbPunishResult> {
  // restorePermissions ловит ошибки getChat/Telegram API внутри себя и всегда возвращает объект.
  const restoreRes = await restorePermissions(api, chatId, userId);
  console.warn('[captcha] sendMessage failed:', sendError);
  if (!restoreRes.ok) {
    console.error(
      '[captcha] restore after send failure failed:',
      chatId,
      userId,
      restoreRes.error || 'unknown'
    );
    try {
      await updateCaptchaMap(chatId, (map) => {
        if (!map[key]) {
          map[key] = {
            ...rec,
            exp: Date.now() - 1,
            retryAfter: 0,
            attempts: 0,
            restoreOnly: true,
            messageId: 0,
          };
        }
      });
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      console.warn('[captcha] save restore retry failed:', chatId, userId, e?.message || error);
    }
  }
  return restoreRes;
}
