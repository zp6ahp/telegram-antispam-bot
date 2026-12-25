import { getChatIds, getChatInfo, getSettings } from '../chatdata.ts';
import { processExpiredCaptchas } from '../captcha.js';
import { getApi } from '../telegram.ts';

/** Обрабатывает просроченные капчи по всем активным чатам с изоляцией ошибок. */
export async function runCaptchaCron({ api = null, processExpired = processExpiredCaptchas } = {}) {
  const botApi = api || (await getApi());
  const ids = await getChatIds();
  let processed = 0;
  const details = [];
  const errors = [];
  for (const id of ids) {
    try {
      const info = await getChatInfo(id);
      if (!info || !info.active) continue;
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
    } catch (/** @type {any} */ chatError) {
      console.warn('[cron] chat processing failed:', id, chatError?.message || chatError);
      errors.push({ chatId: Number(id), error: String(chatError?.message || chatError).slice(0, 200) });
    }
  }
  return { ok: true, chats: ids.length, processed, details, ...(errors.length ? { errors } : {}) };
}
