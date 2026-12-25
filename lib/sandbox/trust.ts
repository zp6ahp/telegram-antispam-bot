import type { AsbChatId, AsbSettings, AsbTelegramUser, AsbTrustRecord } from '@/types/domain.ts';
import { getJSON, setJSON } from '../store.ts';
import { getChatAdminStatus } from '../telegram.ts';
import { logger } from '../logger.ts';

// Непроверенный новичок не должен «зависать» в песочнице 90 дней: если он так и не
// дошёл до доверия, запись истекает через неделю. Доверенные записи живут 30 дней,
// после чего отсутствие записи трактуется как обычный (не песочный) участник.
export const UNTRUSTED_TRUST_TTL_SEC = 7 * 24 * 3600;
export const TRUSTED_TRUST_TTL_SEC = 30 * 24 * 3600;

const trustKey = (chatId: AsbChatId, userId: number): string => `trust:${chatId}:${userId}`;

export async function getTrust(chatId: AsbChatId, userId: number): Promise<AsbTrustRecord | null> {
  const rec = await getJSON<AsbTrustRecord>(trustKey(chatId, userId), null);
  return rec && typeof rec === 'object' ? rec : null;
}

export async function saveTrust(chatId: AsbChatId, userId: number, rec: Partial<AsbTrustRecord>): Promise<void> {
  const ttlSec = rec?.trusted ? TRUSTED_TRUST_TTL_SEC : UNTRUSTED_TRUST_TTL_SEC;
  await setJSON(
    trustKey(chatId, userId),
    { ...rec, updatedAt: Date.now() },
    ttlSec
  );
}

export async function startTrust(chatId: AsbChatId, userId: number): Promise<AsbTrustRecord> {
  const existing = await getTrust(chatId, userId);
  if (existing) {
    await saveTrust(chatId, userId, existing);
    return existing;
  }
  const rec: AsbTrustRecord = {
    count: 0,
    trusted: false,
    bioChecked: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveTrust(chatId, userId, rec);
  return rec;
}

/** Заводит запись песочницы для нового участника (если она включена и он не админ/доверенный). */
export async function startTrustForNewMember(
  chatId: AsbChatId,
  user: AsbTelegramUser | null | undefined,
  settings: AsbSettings | null | undefined
): Promise<AsbTrustRecord | null> {
  if (!settings?.sandbox?.enabled) return null;
  if (!user || user.is_bot) return null;
  if (settings.trustedUsers?.includes(String(user.id))) return null;
  try {
    const status = await getChatAdminStatus(chatId, user.id);
    if (status !== 'not_admin') return null;
  } catch {
    /* если не смогли проверить права — заводим песочницу */
  }
  return startTrust(chatId, user.id);
}

/** Увеличивает счётчик доверия новичка после чистого сообщения. */
export async function advanceTrust({
  chatId,
  user,
  settings,
  trust,
}: {
  chatId: AsbChatId;
  user: AsbTelegramUser;
  settings: AsbSettings;
  trust: AsbTrustRecord;
}): Promise<void> {
  try {
    trust.count = (Number(trust.count) || 0) + 1;
    if (trust.count >= (Number(settings.sandbox.messagesToTrust) || 3)) trust.trusted = true;
    await saveTrust(chatId, user.id, trust);
  } catch (error) {
    const e = error as { message?: string } | null | undefined;
    logger.warn('[trust]', e?.message || error);
  }
}
