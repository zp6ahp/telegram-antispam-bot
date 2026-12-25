import { Api } from 'grammy';
import { getConfig } from '../runtime-config.js';
import { telegramApiRoot } from '../config.js';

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
    g.__asbApi = new Api(botToken, { apiRoot: telegramApiRoot() });
    g.__asbApiToken = botToken;
  }
  return g.__asbApi;
}

/** Обёртка над вызовом Telegram API: принимает promise или функцию-вызов. */
export async function tg(/** @type {any} */ promiseOrFn) {
  try {
    const value = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
    const result = await value;
    return { ok: true, result };
  } catch (/** @type {any} */ error) {
    return {
      ok: false,
      error: error?.description || error?.message || String(error),
    };
  }
}

export async function sendHtml(/** @type {any} */ api, /** @type {any} */ chatId, /** @type {any} */ html, extra = {}) {
  const res = await tg(() => api.sendMessage(chatId, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    })
  );
  if (!res.ok) console.warn('[sendMessage]', chatId, res.error);
  return res.ok ? res.result : null;
}

export async function sendNotice(/** @type {any} */ api, /** @type {any} */ chatId, /** @type {any} */ html, /** @type {any} */ settings, extra = {}) {
  if (settings && settings.silentMode) return null;
  return sendHtml(api, chatId, html, extra);
}
