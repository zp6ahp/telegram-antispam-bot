import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { publishCaptchaCleanupInvalidation } from './cleanup-cache.ts';

/** @param {any} chatId @returns {string} */
const CAPTCHA_KEY = (chatId: any): string => `captchas:${chatId}`;

/** @param {any} chatId @returns {Promise<Record<string, AsbCaptchaRecord>>} */
export async function getCaptchaMap(chatId: any): Promise<Record<string, AsbCaptchaRecord>> {
  const raw = await getJSON(CAPTCHA_KEY(chatId), null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, AsbCaptchaRecord>) : {};
}

/** @param {any} chatId @param {Record<string, AsbCaptchaRecord>} map @returns {Promise<void>} */
async function setCaptchaMap(chatId: any, map: Record<string, AsbCaptchaRecord>): Promise<void> {
  if (!Object.keys(map).length) {
    await kvDel(CAPTCHA_KEY(chatId));
  } else {
    await setJSON(CAPTCHA_KEY(chatId), map);
  }
  await publishCaptchaCleanupInvalidation(chatId);
}

/**
 * Атомарно читает, изменяет и сохраняет карту капч чата под блокировкой.
 * @template T
 * @param {any} chatId
 * @param {(map: Record<string, AsbCaptchaRecord>) => T | Promise<T>} mutator
 * @returns {Promise<T>}
 */
export async function updateCaptchaMap<T>(
  chatId: any,
  mutator: (map: Record<string, AsbCaptchaRecord>) => T | Promise<T>
): Promise<T> {
  return withLock(`lock:captcha:${String(chatId)}`, async () => {
    const map = await getCaptchaMap(chatId);
    const result = await mutator(map);
    await setCaptchaMap(chatId, map);
    return result;
  });
}

/** @param {any} chatId @param {any} userId @returns {Promise<(AsbCaptchaRecord & { expired: boolean }) | null>} */
export async function getPendingCaptcha(
  chatId: any,
  userId: any
): Promise<(AsbCaptchaRecord & { expired: boolean }) | null> {
  const map = await getCaptchaMap(chatId);
  const rec = map[String(userId)];
  if (!rec) return null;
  return { ...rec, expired: rec.exp <= Date.now() };
}
