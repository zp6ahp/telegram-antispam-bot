import { getJSON } from '../store.js';
import { getApi } from '../telegram.js';
import { restorePermissions } from '../moderation/punishments.js';

/**
 * Снимает ограничения с пользователей, у которых остались ожидающие капчи
 * (например, перед удалением чата из панели).
 */
export async function releasePendingCaptchaUsers(chatId, { api = null } = {}) {
  const map = await getJSON(`captchas:${chatId}`, null);
  if (!map || typeof map !== 'object' || Array.isArray(map)) return 0;
  const userIds = Object.keys(map)
    .map(Number)
    .filter((id) => Number.isFinite(id) && id > 0);
  if (!userIds.length) return 0;
  const botApi = api || (await getApi());
  let released = 0;
  for (const userId of userIds) {
    try {
      const res = await restorePermissions(botApi, chatId, userId);
      if (res.ok) released++;
    } catch (error) {
      console.warn('[captcha] release failed:', chatId, userId, error?.message || error);
    }
  }
  return released;
}
