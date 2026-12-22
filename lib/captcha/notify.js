import { tg } from '../telegram.js';
import { getSettings } from '../settings-store.js';
import { logEvent } from '../moderation.js';
import { escapeHtml, mention, truncate } from '../format.js';

/** Уведомляет администраторов чата о невозможности применить действие капчи. */
export async function notifyGivingUp({
  api,
  chatId,
  chatTitle,
  settings,
  userId,
  rec,
  failAction,
  error,
  fallbackNote,
}) {
  let freshSettings = settings;
  const baseReason =
    failAction === 'none'
      ? 'Не удалось снять ограничения после капчи (исчерпаны попытки)'
      : `Не удалось применить наказание «${failAction}» за капчу (исчерпаны попытки)`;
  const reason = fallbackNote ? `${baseReason}. ${fallbackNote}` : baseReason;
  try {
    freshSettings = (await getSettings(chatId)) || settings;
    await logEvent({
      api,
      chatId,
      chatTitle,
      settings: freshSettings,
      entry: {
        type: 'captcha_fail',
        userId,
        userName: rec.name || `ID ${userId}`,
        reason,
        error: String(error || 'unknown').slice(0, 300),
      },
    });
  } catch {
    /* ignore notification failure */
  }
  // Если лог-канал не настроен, уведомляем чат отдельным сообщением.
  if (!freshSettings?.logChannelId) {
    try {
      const html = [
        '🛡️ <b>Капча не пройдена</b>',
        `Пользователь: ${mention({ id: userId, first_name: rec.name || `ID ${userId}` })}`,
        `Причина: ${escapeHtml(truncate(reason, 300))}`,
        ...(error ? [`Ошибка: ${escapeHtml(truncate(String(error), 200))}`] : []),
      ].join('\n');
      const res = await tg(() =>
        api.sendMessage(chatId, html, {
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        })
      );
      if (!res.ok) console.warn('[captcha] admin notification failed:', chatId, res.error);
    } catch (notifyError) {
      console.warn('[captcha] admin notification failed:', chatId, notifyError?.message || notifyError);
    }
  }
}
