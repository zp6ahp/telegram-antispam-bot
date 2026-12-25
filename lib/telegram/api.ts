import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramMessageRef } from '@/types/domain.ts';
import { Api } from 'grammy';
import { getConfig } from '../runtime-config.ts';
import { telegramApiRoot } from '../config.ts';

const g = globalThis;

function errorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { description?: string; message?: string };
    if (e.description) return String(e.description);
    if (e.message) return String(e.message);
  }
  return String(error);
}

/**
 * Экземпляр Bot API для текущего токена. Токен берётся из защищённой
 * конфигурации (панель/переменные окружения) и никогда не логируется.
 */
export async function getApi(): Promise<AsbTelegramApi> {
  const { botToken } = await getConfig();
  if (!botToken) {
    throw new Error('Токен бота не задан. Укажите его в админке: «Настройки бота» → «Токен бота».');
  }
  if (!g.__asbApi || g.__asbApiToken !== botToken) {
    g.__asbApi = new Api(botToken, { apiRoot: telegramApiRoot() });
    g.__asbApiToken = botToken;
  }
  return g.__asbApi as unknown as AsbTelegramApi;
}

/** Обёртка над вызовом Telegram API: принимает promise или функцию-вызов. */
export async function tg<T>(
  promiseOrFn: Promise<T> | (() => Promise<T>)
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  try {
    const value = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
    const result = await value;
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: errorText(error),
    };
  }
}

export async function sendHtml(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  html: string,
  extra: Record<string, unknown> = {}
): Promise<AsbTelegramMessageRef | null> {
  const res = await tg(() => api.sendMessage(chatId, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...extra,
    })
  );
  if (!res.ok) console.warn('[sendMessage]', chatId, res.error);
  return res.ok ? res.result : null;
}

export async function sendNotice(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  html: string,
  settings: AsbSettings | null | undefined,
  extra: Record<string, unknown> = {}
): Promise<AsbTelegramMessageRef | null> {
  if (settings && settings.silentMode) return null;
  return sendHtml(api, chatId, html, extra);
}
