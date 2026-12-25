import type { AsbRuntimeConfig } from '@/types/domain.ts';
import { getConfig } from '../runtime-config.ts';
import { isTelegramTokenFormat, telegramApiRoot } from '../config.ts';
import { t, DEFAULT_LOCALE } from '../i18n/index.ts';

/**
 * Проверяет токен бота через getMe. Возвращает код ошибки без локализованной строки;
 * перевод выполняется на границе API. Сообщения не содержат токен и URL запроса.
 */
export async function verifyBotToken(token: unknown): Promise<{
  ok: true;
  botId: number;
  username: string;
  firstName: string;
} | {
  ok: false;
  code: string;
  params?: Record<string, unknown>;
}> {
  const clean = String(token || '').trim();
  if (!isTelegramTokenFormat(clean)) {
    return { ok: false, code: 'api.webhook.tokenFormatExpected' };
  }
  try {
    const res = await fetch(`${telegramApiRoot()}/bot${clean}/getMe`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: unknown; result?: Record<string, unknown> } | null;
    if (!data) {
      return {
        ok: false,
        code: 'api.webhook.tokenRejected',
        params: { desc: `HTTP ${res.status}` },
      };
    }
    const result = data.result;
    if (data.ok !== true || !result) {
      const desc = data.description ? String(data.description).slice(0, 140) : `HTTP ${res.status}`;
      return { ok: false, code: 'api.webhook.tokenRejected', params: { desc } };
    }
    return {
      ok: true,
      botId: Number(result.id) || 0,
      username: String(result.username || ''),
      firstName: String(result.first_name || ''),
    };
  } catch {
    return { ok: false, code: 'api.webhook.unreachable' };
  }
}

/**
 * Статус вебхука (без секретов). Ошибки возвращаются кодами (code/params);
 * для ответа API используйте localizeWebhookStatus. Токен и URL с токеном не раскрываются.
 */
export interface WebhookStatusInfo {
  url: string;
  pending_update_count: number;
  last_error_date: number | null;
  last_error_message: string | null;
  allowed_updates: string[];
}

export interface WebhookStatus {
  ok: boolean;
  reason?: string;
  code?: string;
  params?: Record<string, unknown>;
  message?: string;
  skipped?: boolean;
  expectedUrl?: string;
  connected?: boolean;
  url?: string;
  info?: WebhookStatusInfo;
  hasSecret?: boolean;
}

export async function getWebhookStatus(): Promise<WebhookStatus> {
  let config: AsbRuntimeConfig;
  try {
    config = await getConfig();
  } catch {
    return { ok: false, reason: 'storage', code: 'api.webhook.readSettingsFailed' };
  }
  if (!config.botToken) {
    return { ok: false, reason: 'no_token', code: 'api.webhook.tokenNotSet' };
  }
  try {
    const res = await fetch(`${telegramApiRoot()}/bot${config.botToken}/getWebhookInfo`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: unknown; result?: Record<string, unknown> } | null;
    if (!data) {
      return {
        ok: false,
        reason: 'api_error',
        code: 'api.webhook.apiError',
        params: { desc: `HTTP ${res.status}` },
      };
    }
    const info = data.result;
    if (data.ok !== true || !info) {
      const desc = data.description ? String(data.description).slice(0, 160) : `HTTP ${res.status}`;
      return { ok: false, reason: 'api_error', code: 'api.webhook.apiError', params: { desc } };
    }
    const expectedUrl = config.appUrl ? `${config.appUrl}/api/webhook` : '';
    return {
      ok: true,
      expectedUrl,
      connected: Boolean(info.url && expectedUrl && info.url === expectedUrl),
      url: String(info.url || ''),
      info: {
        url: String(info.url || ''),
        pending_update_count: Number(info.pending_update_count) || 0,
        last_error_date: typeof info.last_error_date === 'number' ? info.last_error_date : null,
        last_error_message: info.last_error_message ? String(info.last_error_message).slice(0, 300) : null,
        allowed_updates: Array.isArray(info.allowed_updates) ? info.allowed_updates.map(String) : [],
      },
      hasSecret: Boolean(config.webhookSecret),
    };
  } catch {
    return {
      ok: false,
      reason: 'network',
      code: 'api.webhook.statusFetchFailed',
    };
  }
}

type WebhookLike = { ok?: boolean; code?: string; params?: Record<string, unknown> };

export type LocalizedWebhook<T> = T extends null | undefined
  ? T
  : Omit<NonNullable<T>, 'code' | 'params'> & { message?: string };

/** Локализует статус вебхука на границе API. */
export function localizeWebhookStatus<T extends WebhookLike | null | undefined>(
  status: T,
  locale: string = DEFAULT_LOCALE
): LocalizedWebhook<T> {
  if (!status || status.ok || !status.code) return status as LocalizedWebhook<T>;
  const { code, params, ...rest } = status;
  return { ...rest, message: t(locale, code, params) } as LocalizedWebhook<T>;
}

/** Локализует результат применения вебхука на границе API. */
export function localizeWebhookResult<T extends WebhookLike | null | undefined>(
  result: T,
  locale: string = DEFAULT_LOCALE
): LocalizedWebhook<T> {
  if (!result || result.ok || !result.code) return result as LocalizedWebhook<T>;
  const { code, params, ...rest } = result;
  return { ...rest, message: t(locale, code, params) } as LocalizedWebhook<T>;
}

/**
 * Обезличивает ошибку Telegram API: вырезает токен бота, bot-URL и ссылки на API.
 * Используется там, где ошибка возвращается в API-ответ или лог.
 */
export function sanitizeTelegramError(error: unknown, token = ''): string {
  const e = error as { description?: string; message?: string } | null | undefined;
  let text = String(e?.description || e?.message || error || 'Telegram API error');
  const secrets = new Set(
    [token, process.env.BOT_TOKEN, process.env.TELEGRAM_BOT_TOKEN].filter((v): v is string => Boolean(v)).map(String)
  );
  for (const secret of secrets) {
    if (secret) text = text.split(secret).join('[token]');
  }
  text = text.replace(/bot\d+:[A-Za-z0-9_-]+/gi, 'bot[token]');
  text = text.replace(/https?:\/\/api\.telegram\.org\/[^\s"'<>]+/gi, 'Telegram API');
  return text.slice(0, 300);
}
