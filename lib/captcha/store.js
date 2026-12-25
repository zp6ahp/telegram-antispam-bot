import { getJSON, setJSON, kvDel, withLock } from '../store.js';
import { publishCaptchaCleanupInvalidation } from './cleanup-cache.js';

const CAPTCHA_KEY = (/** @type {any} */ chatId) => `captchas:${chatId}`;

export async function getCaptchaMap(/** @type {any} */ chatId) {
  const raw = await getJSON(CAPTCHA_KEY(chatId), null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

async function setCaptchaMap(/** @type {any} */ chatId, /** @type {any} */ map) {
  if (!Object.keys(map).length) {
    await kvDel(CAPTCHA_KEY(chatId));
  } else {
    await setJSON(CAPTCHA_KEY(chatId), map);
  }
  await publishCaptchaCleanupInvalidation(chatId);
}

/** Атомарно читает, изменяет и сохраняет карту капч чата под блокировкой. */
export async function updateCaptchaMap(/** @type {any} */ chatId, /** @type {any} */ mutator) {
  return withLock(`lock:captcha:${String(chatId)}`, async () => {
    const map = await getCaptchaMap(chatId);
    const result = await mutator(map);
    await setCaptchaMap(chatId, map);
    return result;
  });
}

export async function getPendingCaptcha(/** @type {any} */ chatId, /** @type {any} */ userId) {
  const map = await getCaptchaMap(chatId);
  const rec = map[String(userId)];
  if (!rec) return null;
  return { ...rec, expired: rec.exp <= Date.now() };
}
