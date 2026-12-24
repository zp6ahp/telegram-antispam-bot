import { getConfig } from '../runtime-config.js';
import { getApi } from '../telegram.js';
import { getBotCommands, ALLOWED_UPDATES } from './constants.js';
import { sanitizeTelegramError } from './api.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Устанавливает вебхук Telegram на ${appUrl}/api/webhook и меню команд
 * на английском (по умолчанию), русском и испанском.
 * Требует токен бота и секрет вебхука (чтобы входящие запросы проверялись).
 */
export async function applyWebhook({ dropPendingUpdates = false, locale = DEFAULT_LOCALE } = {}) {
  const config = await getConfig();
  if (!config.botToken) {
    throw new Error(t(locale, 'api.webhook.tokenMissing'));
  }
  if (!config.appUrl) {
    throw new Error(t(locale, 'api.webhook.appUrlMissing'));
  }
  if (!/^https:\/\//i.test(config.appUrl)) {
    throw new Error(t(locale, 'api.webhook.appUrlHttps'));
  }
  if (!config.webhookSecret) {
    throw new Error(t(locale, 'api.webhook.secretMissing'));
  }

  const api = await getApi();
  const webhookUrl = `${config.appUrl}/api/webhook`;
  try {
    await api.setWebhook(webhookUrl, {
      allowed_updates: ALLOWED_UPDATES,
      drop_pending_updates: Boolean(dropPendingUpdates),
      secret_token: config.webhookSecret,
    });
  } catch (error) {
    throw new Error(sanitizeTelegramError(error, config.botToken, locale));
  }
  let commandsOk = true;
  let commandsError = '';
  const defaultCommands = getBotCommands('en');
  try {
    // По умолчанию — английский; для ru/es Telegram отдаёт локализованные описания.
    await api.setMyCommands(defaultCommands);
    await api.setMyCommands(getBotCommands('ru'), { language_code: 'ru' });
    await api.setMyCommands(getBotCommands('es'), { language_code: 'es' });
  } catch (error) {
    commandsOk = false;
    commandsError = sanitizeTelegramError(error, config.botToken, locale);
    console.warn('[webhook] setMyCommands failed:', commandsError);
  }
  let info = null;
  let webhookInfoError = '';
  try {
    info = await api.getWebhookInfo();
  } catch (error) {
    webhookInfoError = sanitizeTelegramError(error, config.botToken, locale);
    console.warn('[webhook] getWebhookInfo failed:', webhookInfoError);
  }
  return {
    webhookUrl,
    webhook: info
      ? {
          url: info.url || '',
          pending_update_count: Number(info.pending_update_count) || 0,
          last_error_date: info.last_error_date || null,
          last_error_message: info.last_error_message || null,
          allowed_updates: info.allowed_updates || [],
        }
      : null,
    commands: defaultCommands.length,
    commandsOk,
    ...(commandsError ? { commandsError } : {}),
    ...(webhookInfoError ? { webhookInfoError } : {}),
  };
}

export async function removeWebhook({ dropPendingUpdates = false } = {}) {
  const api = await getApi();
  await api.deleteWebhook({ drop_pending_updates: Boolean(dropPendingUpdates) });
  return { ok: true };
}
