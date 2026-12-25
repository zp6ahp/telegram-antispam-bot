import { getConfig } from '../runtime-config.ts';
import { getApi } from '../telegram.ts';
import { getBotCommands, ALLOWED_UPDATES } from './constants.ts';
import { sanitizeTelegramError } from './api.ts';
import { AppError } from '../errors.ts';
import type { AsbWebhookInfo } from '@/types/domain.ts';

/**
 * Устанавливает вебхук Telegram на ${appUrl}/api/webhook и меню команд
 * на английском (по умолчанию), русском и испанском.
 * Требует токен бота и секрет вебхука (чтобы входящие запросы проверялись).
 */
/** @param {{ dropPendingUpdates?: boolean }} [options] */
export async function applyWebhook({ dropPendingUpdates = false }: { dropPendingUpdates?: boolean } = {}) {
  const config = await getConfig();
  if (!config.botToken) {
    throw new AppError('api.webhook.tokenMissing');
  }
  if (!config.appUrl) {
    throw new AppError('api.webhook.appUrlMissing');
  }
  if (!/^https:\/\//i.test(config.appUrl)) {
    throw new AppError('api.webhook.appUrlHttps');
  }
  if (!config.webhookSecret) {
    throw new AppError('api.webhook.secretMissing');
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
    throw new Error(sanitizeTelegramError(error, config.botToken));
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
    commandsError = sanitizeTelegramError(error, config.botToken);
    console.warn('[webhook] setMyCommands failed:', commandsError);
  }
  let info: AsbWebhookInfo | null = null;
  let webhookInfoError = '';
  try {
    info = await api.getWebhookInfo();
  } catch (error) {
    webhookInfoError = sanitizeTelegramError(error, config.botToken);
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

/** @param {{ dropPendingUpdates?: boolean }} [options] */
export async function removeWebhook({ dropPendingUpdates = false }: { dropPendingUpdates?: boolean } = {}): Promise<{ ok: true }> {
  const api = await getApi();
  await api.deleteWebhook({ drop_pending_updates: Boolean(dropPendingUpdates) });
  return { ok: true };
}
