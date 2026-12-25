import { incMetric, observeMetric } from '../metrics.ts';
import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramMessageRef } from '@/types/domain.ts';
import { Api } from 'grammy';
import { getConfig } from '../runtime-config.ts';
import { telegramApiRoot } from '../config.ts';
import { errorMessage } from '../errors.ts';
import { logger } from '../logger.ts';

const g = globalThis;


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
  // Совместимость с grammY проверяется контрактом types/api-contract.ts.
  return g.__asbApi as AsbTelegramApi;
}

/** Обёртка над вызовом Telegram API: принимает promise или функцию-вызов. */
export async function tg<T>(
  promiseOrFn: Promise<T> | (() => Promise<T>)
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  const startedAt = performance.now();
  incMetric('telegram.api.calls');
  try {
    const value = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
    const result = await value;
    return { ok: true, result };
  } catch (error) {
    incMetric('telegram.api.errors');
    return {
      ok: false,
      error: errorMessage(error),
    };
  } finally {
    observeMetric('telegram.api.latency_ms', performance.now() - startedAt);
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
  if (!res.ok) logger.warn('[sendMessage]', chatId, res.error);
  return res.ok ? res.result : null;
}

export async function sendNotice(
  api: AsbTelegramApi,
  chatId: AsbChatId,
  html: string,
  settings: AsbSettings | null | undefined,
  extra: Record<string, unknown> = {}
): Promise<AsbTelegramMessageRef | null> {
  if (settings?.silentMode) return null;
  return sendHtml(api, chatId, html, extra);
}
