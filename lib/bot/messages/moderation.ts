import { runFilters, applyViolation } from '../../moderation.ts';
import { advanceTrust } from '../../sandbox.ts';
import { handleSandboxMessage } from './sandbox.ts';
import { settingsLocale } from '../helpers/locale.ts';

/** Этап модерации обычного сообщения: песочница → фильтры → наказание/лог → доверие. */
/**
 * @param {{ api: AsbTelegramApi, chat: AsbTelegramChat, chatId: any, settings: AsbSettings, msg: AsbTelegramMessage, user: AsbTelegramUser, trust: AsbTrustRecord | null, inSandbox: boolean, isEdited: boolean }} input
 * @returns {Promise<void>}
 */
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
  chatId: any;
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

  /** @type {AsbViolation | null} */
  let violation = null;
  try {
    violation = await runFilters({
      msg,
      chatId,
      userId: user.id,
      settings,
      trackCounters: !isEdited,
      locale: settingsLocale(settings),
    });
  } catch (error: any) {
    console.warn('[filters]', error?.message || error);
    return;
  }
  if (violation) {
    try {
      await applyViolation({ api, chatId, chat, settings, message: msg, user, violation });
    } catch (error: any) {
      console.warn('[applyViolation]', error?.message || error);
    }
    return;
  }

  if (inSandbox && !isEdited) {
    await advanceTrust({ chatId, user, settings, trust: (trust as AsbTrustRecord) });
  }
}
