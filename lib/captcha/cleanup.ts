import type { AsbCaptchaRecord, AsbChatId, AsbTelegramApi } from '@/types/domain.ts';
import { getJSON } from '../store.ts';
import { getApi } from '../telegram.ts';
import { restorePermissions } from '../moderation/punishments.ts';
import { logger } from '../logger.ts';

/** Снимает ограничения с пользователей, у которых остались ожидающие капчи (например, перед удалением чата из панели). */
export async function releasePendingCaptchaUsers(
  chatId: AsbChatId,
  { api = null }: { api?: AsbTelegramApi | null } = {}
): Promise<number> {
  const map = await getJSON<Record<string, AsbCaptchaRecord>>(`captchas:${chatId}`, null);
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
        } catch (error) {
          const e = error as { message?: string } | null | undefined;
          logger.warn('[captcha] release failed:', chatId, userId, e?.message || error);
          return false;
        }
      })
    );
    released += results.filter((r) => r.status === 'fulfilled' && r.value === true).length;
  }
  return released;
}
