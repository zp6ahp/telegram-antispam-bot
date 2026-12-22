import { tg } from '../telegram.js';
import { bumpStats } from '../chatdata.js';
import { getSettings } from '../settings-store.js';
import { restorePermissions, logEvent } from '../moderation.js';
import { fullName } from '../format.js';
import { startTrustForNewMember } from '../sandbox.js';
import { updateCaptchaMap } from './store.js';

export async function handleCaptchaCallback({ api, chatId, chatTitle, user, data }) {
  const parts = String(data || '').split(':');
  const ownerId = Number(parts[1]);
  const idx = Number(parts[2]);

  if (!Number.isFinite(ownerId) || !Number.isFinite(idx)) {
    return { answer: 'Некорректная кнопка.', alert: false };
  }
  if (Number(user.id) !== ownerId) {
    return { answer: 'Это чужая капча. Пройдите свою проверку.', alert: false };
  }

  const settings = await getSettings(chatId);
  const key = String(ownerId);
  // Капча отключена или модерация выключена — не наказываем, просто снимаем ограничения.
  if (!settings.enabled || !settings.captcha?.enabled) {
    const removed = await updateCaptchaMap(chatId, (map) => {
      const rec = map[key];
      if (!rec) return null;
      delete map[key];
      return rec;
    });
    if (removed) {
      const restore = await restorePermissions(api, chatId, user.id);
      if (!restore.ok) {
        await updateCaptchaMap(chatId, (map) => {
          if (!map[key]) map[key] = removed;
        });
        return {
          answer: 'Не удалось снять ограничения. Попробуйте ещё раз или обратитесь к администратору.',
          alert: true,
          error: restore.error,
        };
      }
      if (removed.messageId) await tg(() => api.deleteMessage(chatId, removed.messageId));
    }
    return { answer: 'Проверка капчи отключена администратором.', alert: false };
  }
  const outcome = await updateCaptchaMap(chatId, (map) => {
    const rec = map[key];
    if (!rec) return { answer: 'Капча уже неактивна.', alert: false };
    if (rec.exp <= Date.now()) return { answer: 'Время вышло.', alert: true, expired: true };
    if (!Array.isArray(rec.opts) || rec.opts[idx] === undefined) {
      return { answer: 'Неверная кнопка.', alert: false };
    }
    if (idx !== rec.ans) {
      return { answer: '❌ Неверно, попробуйте ещё раз.', alert: true };
    }
    delete map[key];
    return { rec };
  });
  if (!outcome.rec) return outcome;
  const rec = outcome.rec;

  const restore = await restorePermissions(api, chatId, user.id);
  if (!restore.ok) {
    // Не удалось снять ограничения — возвращаем капчу, чтобы можно было повторить.
    await updateCaptchaMap(chatId, (map) => {
      if (!map[key]) map[key] = rec;
    });
    return {
      answer: 'Не удалось снять ограничения. Попробуйте ещё раз или обратитесь к администратору.',
      alert: true,
      error: restore.error,
    };
  }
  if (rec.messageId) {
    await tg(() => api.deleteMessage(chatId, rec.messageId));
  }

  await bumpStats(chatId, { captchaPass: 1 });
  if (settings.sandbox?.enabled) {
    try {
      await startTrustForNewMember(chatId, user, settings);
    } catch (error) {
      console.warn('[sandbox] start trust failed:', error?.message || error);
    }
  }
  await logEvent({
    api,
    chatId,
    chatTitle,
    settings,
    entry: {
      type: 'captcha_pass',
      userId: user.id,
      userName: fullName(user),
      by: 'Капча',
    },
  });

  return { answer: '✅ Проверка пройдена! Приятного общения.', alert: false, passed: true };
}
