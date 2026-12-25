import { runFilters, applyViolation } from '../../moderation.js';
import { advanceTrust } from '../../sandbox.js';
import { handleSandboxMessage } from './sandbox.js';
import { settingsLocale } from '../helpers/locale.js';

/** Этап модерации обычного сообщения: песочница → фильтры → наказание/лог → доверие. */
export async function moderateMessage(/** @type {any} */ {
  api,
  chat,
  chatId,
  settings,
  msg,
  user,
  trust,
  inSandbox,
  isEdited,
}) {
  if (inSandbox) {
    if (await handleSandboxMessage({ api, chat, chatId, settings, msg, user, trust })) {
      return;
    }
  }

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
  } catch (/** @type {any} */ error) {
    console.warn('[filters]', error?.message || error);
    return;
  }
  if (violation) {
    try {
      await applyViolation({ api, chatId, chat, settings, message: msg, user, violation });
    } catch (/** @type {any} */ error) {
      console.warn('[applyViolation]', error?.message || error);
    }
    return;
  }

  if (inSandbox && !isEdited) {
    await advanceTrust({ chatId, user, settings, trust });
  }
}
