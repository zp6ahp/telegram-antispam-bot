import { getJSON, setJSON } from '../store.js';
import { getChatAdminStatus } from '../telegram.js';

// Непроверенный новичок не должен «зависать» в песочнице 90 дней: если он так и не
// дошёл до доверия, запись истекает через неделю. Доверенные записи живут 30 дней,
// после чего отсутствие записи трактуется как обычный (не песочный) участник.
export const UNTRUSTED_TRUST_TTL_SEC = 7 * 24 * 3600;
export const TRUSTED_TRUST_TTL_SEC = 30 * 24 * 3600;

const trustKey = (/** @type {any} */ chatId, /** @type {any} */ userId) => `trust:${chatId}:${userId}`;

/** @param {any} chatId @param {any} userId @returns {Promise<AsbTrustRecord | null>} */
export async function getTrust(chatId, userId) {
  const rec = await getJSON(trustKey(chatId, userId), null);
  return rec && typeof rec === 'object' ? rec : null;
}

/** @param {any} chatId @param {any} userId @param {Partial<AsbTrustRecord>} rec @returns {Promise<void>} */
export async function saveTrust(chatId, userId, rec) {
  const ttlSec = rec?.trusted ? TRUSTED_TRUST_TTL_SEC : UNTRUSTED_TRUST_TTL_SEC;
  await setJSON(
    trustKey(chatId, userId),
    { ...rec, updatedAt: Date.now() },
    ttlSec
  );
}

/** @param {any} chatId @param {any} userId @returns {Promise<AsbTrustRecord>} */
export async function startTrust(chatId, userId) {
  const existing = await getTrust(chatId, userId);
  if (existing) {
    await saveTrust(chatId, userId, existing);
    return existing;
  }
  /** @type {AsbTrustRecord} */
  const rec = {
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
/**
 * @param {any} chatId
 * @param {AsbTelegramUser | null | undefined} user
 * @param {AsbSettings | null | undefined} settings
 * @returns {Promise<AsbTrustRecord | null>}
 */
export async function startTrustForNewMember(chatId, user, settings) {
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
/**
 * @param {{ chatId: any, user: AsbTelegramUser, settings: AsbSettings, trust: AsbTrustRecord }} input
 * @returns {Promise<void>}
 */
export async function advanceTrust({ chatId, user, settings, trust }) {
  try {
    trust.count = (Number(trust.count) || 0) + 1;
    if (trust.count >= (Number(settings.sandbox.messagesToTrust) || 3)) trust.trusted = true;
    await saveTrust(chatId, user.id, trust);
  } catch (/** @type {any} */ error) {
    console.warn('[trust]', error?.message || error);
  }
}
