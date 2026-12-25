import type { AsbChatId, AsbSettings, AsbTelegramApi, AsbTelegramChat, AsbTelegramMessage, AsbTelegramUser, AsbTrustRecord, AsbViolation } from '@/types/domain.ts';
import { runFilters, applyViolation } from '../../moderation.ts';
import { advanceTrust } from '../../sandbox.ts';
import { handleSandboxMessage } from './sandbox.ts';
import { settingsLocale } from '../helpers/locale.ts';
import { errorMessage } from '../../errors.ts';
import { logger } from '../../logger.ts';

/** Этап модерации обычного сообщения: песочница → фильтры → наказание/лог → доверие. */
export async function moderateMessage({
  api,
  chat,
  chatId,
  settings,
  msg,
  user,
  trust,
  inSandbox,
  isEdited,
}: {
  api: AsbTelegramApi;
  chat: AsbTelegramChat;
  chatId: AsbChatId;
  settings: AsbSettings;
  msg: AsbTelegramMessage;
  user: AsbTelegramUser;
  trust: AsbTrustRecord | null;
  inSandbox: boolean;
  isEdited: boolean;
}): Promise<void> {
  if (inSandbox) {
    if (await handleSandboxMessage({ api, chat, chatId, settings, msg, user, trust: (trust as AsbTrustRecord) })) {
      return;
    }
  }

  let violation: AsbViolation | null = null;
  try {
    violation = await runFilters({
      msg,
      chatId,
      userId: user.id,
      settings,
      trackCounters: !isEdited,
      locale: settingsLocale(settings),
    });
  } catch (error) {
    logger.warn('[filters]', errorMessage(error));
    return;
  }
  if (violation) {
    try {
      await applyViolation({ api, chatId, chat, settings, message: msg, user, violation });
    } catch (error) {
      logger.warn('[applyViolation]', errorMessage(error));
    }
    return;
  }

  if (inSandbox && !isEdited) {
    await advanceTrust({ chatId, user, settings, trust: (trust as AsbTrustRecord) });
  }
}
