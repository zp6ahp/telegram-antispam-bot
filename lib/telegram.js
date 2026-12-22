import { Api } from 'grammy';
import { getConfig } from './runtime-config.js';
import { isAdminId } from './config.js';
import { getJSON, setJSON } from './store.js';

const g = globalThis;

/**
 * Экземпляр Bot API для текущего токена. Токен берётся из защищённой
 * конфигурации (панель/переменные окружения) и никогда не логируется.
 */
export async function getApi() {
  const { botToken } = await getConfig();
  if (!botToken) {
    throw new Error('Токен бота не задан. Укажите его в админке: «Настройки бота» → «Токен бота».');
  }
  if (!g.__asbApi || g.__asbApiToken !== botToken) {
    g.__asbApi = new Api(botToken);
    g.__asbApiToken = botToken;
  }
  return g.__asbApi;
}

export async function isGlobalAdmin(userId) {
  const { adminIds } = await getConfig();
  return isAdminId(adminIds, userId);
}

/** Обёртка над вызовом Telegram API: возвращает {ok, result} или {ok:false, error}. */
export async function tg(promise) {
  try {
    const result = await promise;
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: error?.description || error?.message || String(error),
    };
  }
}

export async function sendHtml(api, chatId, html, extra = {}) {
  const res = await tg(
    api.sendMessage(chatId, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    })
  );
  if (!res.ok) console.warn('[sendMessage]', chatId, res.error);
  return res.ok ? res.result : null;
}

export async function sendNotice(api, chatId, html, settings, extra = {}) {
  if (settings && settings.silentMode) return null;
  return sendHtml(api, chatId, html, extra);
}

const MEMBER_TTL_MS = 5 * 60 * 1000;
// Ошибку Telegram нельзя кэшировать как «обычный участник» на 5 минут: иначе
// администратор во время сбоя API может попасть под модерацию.
const MEMBER_ERROR_TTL_MS = 10 * 1000;

/**
 * Кэширует информацию об участнике чата на 5 минут,
 * чтобы не дёргать Telegram API на каждое сообщение.
 * Неопределённый статус (ошибка API) кэшируется только на 10 секунд.
 */
export async function getMemberCached(chatId, userId) {
  const key = `member:${chatId}:${userId}`;
  const cached = await getJSON(key, null);
  if (cached && cached.freshUntil > Date.now()) return cached;

  let status = 'unknown';
  let customTitle = '';
  let failed = false;
  try {
    const api = await getApi();
    const member = await api.getChatMember(chatId, userId);
    status = member.status || 'unknown';
    if (status === 'unknown') failed = true;
    customTitle = member.custom_title || '';
  } catch (error) {
    const msg = String(error?.description || error?.message || '');
    if (/participant|not found|USER_NOT_PARTICIPANT/i.test(msg)) {
      status = 'left';
    } else {
      failed = true;
    }
  }
  const ttlMs = failed ? MEMBER_ERROR_TTL_MS : MEMBER_TTL_MS;
  const data = {
    status,
    customTitle,
    freshUntil: Date.now() + ttlMs,
  };
  await setJSON(key, data, Math.floor(ttlMs / 1000) + 5);
  return data;
}

export async function isChatAdmin(chatId, userId) {
  if (await isGlobalAdmin(userId)) return true;
  const member = await getMemberCached(chatId, userId);
  return member.status === 'creator' || member.status === 'administrator';
}

export function isTrusted(settings, userId) {
  return Boolean(settings?.trustedUsers?.includes(String(userId)));
}

/** Нужно ли не трогать пользователя (админ чата, глобальный админ или доверенный). */
export async function isExempt(settings, chatId, userId) {
  if (isTrusted(settings, userId)) return true;
  if (await isGlobalAdmin(userId)) return true;
  if (!settings.exemptAdmins) return false;
  const member = await getMemberCached(chatId, userId);
  return member.status === 'creator' || member.status === 'administrator';
}
