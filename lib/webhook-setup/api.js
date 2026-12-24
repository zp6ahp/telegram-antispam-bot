import { getConfig } from '../runtime-config.js';
import { isTelegramTokenFormat } from '../config.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Проверяет токен бота через getMe. Сообщения об ошибках не содержат токен
 * и URL запроса; сетевые ошибки возвращаются обезличенно.
 * @returns {Promise<{ok:true, botId:number, username:string, firstName:string}|{ok:false, error:string}>}
 */
export async function verifyBotToken(token, locale = DEFAULT_LOCALE) {
  const clean = String(token || '').trim();
  if (!isTelegramTokenFormat(clean)) {
    return { ok: false, error: t(locale, 'api.webhook.tokenFormatExpected') };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${clean}/getMe`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !data.result) {
      const desc = data && data.description ? String(data.description).slice(0, 140) : `HTTP ${res.status}`;
      return { ok: false, error: t(locale, 'api.webhook.tokenRejected', { desc }) };
    }
    return {
      ok: true,
      botId: Number(data.result.id) || 0,
      username: String(data.result.username || ''),
      firstName: String(data.result.first_name || ''),
    };
  } catch {
    return { ok: false, error: t(locale, 'api.webhook.unreachable') };
  }
}

/**
 * Статус вебхука (без секретов). Никогда не возвращает токен и не пробрасывает
 * текст сетевой ошибки, который может содержать URL с токеном.
 */
export async function getWebhookStatus(locale = DEFAULT_LOCALE) {
  let config;
  try {
    config = await getConfig();
  } catch {
    return { ok: false, reason: 'storage', message: t(locale, 'api.webhook.readSettingsFailed') };
  }
  if (!config.botToken) {
    return { ok: false, reason: 'no_token', message: t(locale, 'api.webhook.tokenNotSet') };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${config.botToken}/getWebhookInfo`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !data.result) {
      const desc = data && data.description ? String(data.description).slice(0, 160) : `HTTP ${res.status}`;
      return { ok: false, reason: 'api_error', message: `Telegram API: ${desc}` };
    }
    const info = data.result;
    const expectedUrl = config.appUrl ? `${config.appUrl}/api/webhook` : '';
    return {
      ok: true,
      expectedUrl,
      connected: Boolean(info.url && expectedUrl && info.url === expectedUrl),
      url: String(info.url || ''),
      info: {
        url: String(info.url || ''),
        pending_update_count: Number(info.pending_update_count) || 0,
        last_error_date: info.last_error_date || null,
        last_error_message: info.last_error_message ? String(info.last_error_message).slice(0, 300) : null,
        allowed_updates: Array.isArray(info.allowed_updates) ? info.allowed_updates : [],
      },
      hasSecret: Boolean(config.webhookSecret),
    };
  } catch {
    return {
      ok: false,
      reason: 'network',
      message: t(locale, 'api.webhook.statusFetchFailed'),
    };
  }
}

/**
 * Обезличивает ошибку Telegram API: вырезает токен бота, bot-URL и ссылки на API.
 * Используется там, где ошибка возвращается в API-ответ или лог.
 */
export function sanitizeTelegramError(error, token = '', locale = DEFAULT_LOCALE) {
  let text = String(error?.description || error?.message || error || t(locale, 'api.webhook.unknownTelegramError'));
  const secrets = new Set(
    [token, process.env.BOT_TOKEN, process.env.TELEGRAM_BOT_TOKEN].filter(Boolean).map(String)
  );
  for (const secret of secrets) {
    if (secret) text = text.split(secret).join('[token]');
  }
  text = text.replace(/bot\d+:[A-Za-z0-9_-]+/gi, 'bot[token]');
  text = text.replace(/https?:\/\/api\.telegram\.org\/[^\s"'<>]+/gi, 'Telegram API');
  return text.slice(0, 300);
}
