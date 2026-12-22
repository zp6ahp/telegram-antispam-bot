import { getJSON, setJSON, kvDel, withLock } from '../store.js';
import { publishCaptchaCleanupInvalidation } from './cleanup-cache.js';

const CAPTCHA_KEY = (chatId) => `captchas:${chatId}`;

export async function getCaptchaMap(chatId) {
  const raw = await getJSON(CAPTCHA_KEY(chatId), null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

async function setCaptchaMap(chatId, map) {
  if (!Object.keys(map).length) {
    await kvDel(CAPTCHA_KEY(chatId));
  } else {
    await setJSON(CAPTCHA_KEY(chatId), map);
  }
  await publishCaptchaCleanupInvalidation(chatId);
}

/** Атомарно читает, изменяет и сохраняет карту капч чата под блокировкой. */
export async function updateCaptchaMap(chatId, mutator) {
  return withLock(`lock:captcha:${String(chatId)}`, async () => {
    const map = await getCaptchaMap(chatId);
    const result = await mutator(map);
    await setCaptchaMap(chatId, map);
    return result;
  });
}

export async function getPendingCaptcha(chatId, userId) {
  const map = await getCaptchaMap(chatId);
  const rec = map[String(userId)];
  if (!rec) return null;
  return { ...rec, expired: rec.exp <= Date.now() };
}
