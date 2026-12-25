import { getJSON } from '../store.ts';
import { getApi } from '../telegram.ts';
import { restorePermissions } from '../moderation/punishments.ts';

/**
 * Снимает ограничения с пользователей, у которых остались ожидающие капчи
 * (например, перед удалением чата из панели).
 */
/**
 * @param {any} chatId
 * @param {{ api?: AsbTelegramApi | null }} [options]
 * @returns {Promise<number>}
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
  const BATCH_SIZE = 5;
  for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
    const batch = userIds.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (userId) => {
        try {
          const res = await restorePermissions(botApi, chatId, userId);
          return res.ok;
        } catch (/** @type {any} */ error) {
          console.warn('[captcha] release failed:', chatId, userId, error?.message || error);
          return false;
        }
      })
    );
    released += results.filter((r) => r.status === 'fulfilled' && r.value === true).length;
  }
  return released;
}
