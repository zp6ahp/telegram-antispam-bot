import type { AsbAd, AsbAdSendResult, AsbTelegramApi } from '@/types/domain.ts';
import { tg } from '../telegram.ts';
import { queueDeletion } from './deletions.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';
import type { AsbChatId } from '@/types/domain.ts';
import { logger } from '../logger.ts';

export async function sendAd(api: AsbTelegramApi, chatId: AsbChatId, ad: AsbAd): Promise<AsbAdSendResult> {
  const options: {
    parse_mode: string;
    disable_notification: boolean;
    reply_markup?: { inline_keyboard: { text: string; url: string }[][] };
  } = {
    parse_mode: 'HTML',
    disable_notification: Boolean(ad.disableNotification),
  };
  if (ad.buttonText && ad.buttonUrl) {
    options.reply_markup = {
      inline_keyboard: [[{ text: ad.buttonText, url: ad.buttonUrl }]],
    };
  }
  const res = ad.photoUrl
    ? await tg(() => api.sendPhoto(chatId, ad.photoUrl, { ...options, caption: ad.text }))
    : await tg(() => api.sendMessage(chatId, ad.text, options));
  if (!res.ok) return { ok: false, error: res.error || t(DEFAULT_LOCALE, 'api.ads.sendError') };

  const messageId = res.result?.message_id;
  if (messageId && ad.pin) {
    await tg(() => api.pinChatMessage(chatId, messageId, { disable_notification: true }));
  }
  if (messageId && Number(ad.deleteAfterMinutes) > 0) {
    try {
      await queueDeletion(chatId, messageId, Date.now() + Number(ad.deleteAfterMinutes) * 60000);
    } catch (error) {
      const e = error as { message?: string } | null | undefined;
      logger.warn('[ads] queue deletion failed:', chatId, messageId, e?.message || error);
    }
  }
  return { ok: true, messageId };
}
