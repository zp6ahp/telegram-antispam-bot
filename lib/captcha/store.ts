import type { AsbCaptchaRecord, AsbChatId } from '@/types/domain.ts';
import { getJSON, setJSON, kvDel, withLock } from '../store.ts';
import { publishCaptchaCleanupInvalidation } from './cleanup-cache.ts';

const CAPTCHA_KEY = (chatId: AsbChatId): string => `captchas:${chatId}`;

export async function getCaptchaMap(chatId: AsbChatId): Promise<Record<string, AsbCaptchaRecord>> {
  const raw = await getJSON<Record<string, AsbCaptchaRecord>>(CAPTCHA_KEY(chatId), null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

async function setCaptchaMap(chatId: AsbChatId, map: Record<string, AsbCaptchaRecord>): Promise<void> {
  if (!Object.keys(map).length) {
    await kvDel(CAPTCHA_KEY(chatId));
  } else {
    await setJSON(CAPTCHA_KEY(chatId), map);
  }
  await publishCaptchaCleanupInvalidation(chatId);
}

/**
 * Атомарно читает, изменяет и сохраняет карту капч чата под блокировкой.
 */
export async function updateCaptchaMap<T>(
  chatId: AsbChatId,
  mutator: (map: Record<string, AsbCaptchaRecord>) => T | Promise<T>
): Promise<T> {
  return withLock(`lock:captcha:${String(chatId)}`, async () => {
    const map = await getCaptchaMap(chatId);
    const result = await mutator(map);
    await setCaptchaMap(chatId, map);
    return result;
  });
}

export async function getPendingCaptcha(
  chatId: AsbChatId,
  userId: number
): Promise<(AsbCaptchaRecord & { expired: boolean }) | null> {
  const map = await getCaptchaMap(chatId);
  const rec = map[String(userId)];
  if (!rec) return null;
  return { ...rec, expired: rec.exp <= Date.now() };
}
