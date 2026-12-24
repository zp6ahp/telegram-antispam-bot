import { tg } from '../telegram.js';
import { queueDeletion } from './deletions.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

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
    res = await tg(() => api.sendPhoto(chatId, ad.photoUrl, { ...options, caption: ad.text }));
  } else {
    res = await tg(() => api.sendMessage(chatId, ad.text, options));
  }
  if (!res.ok) return { ok: false, error: res.error || t(DEFAULT_LOCALE, 'api.ads.sendError') };

  const messageId = res.result?.message_id;
  if (messageId && ad.pin) {
    await tg(() => api.pinChatMessage(chatId, messageId, { disable_notification: true }));
  }
  if (messageId && Number(ad.deleteAfterMinutes) > 0) {
    try {
      await queueDeletion(chatId, messageId, Date.now() + Number(ad.deleteAfterMinutes) * 60000);
    } catch (error) {
      console.warn('[ads] queue deletion failed:', chatId, messageId, error?.message || error);
    }
  }
  return { ok: true, messageId };
}
